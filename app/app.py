"""Loopback browser and API for the isolated ordinary-news workspace."""

import fcntl
import json
import sqlite3
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from langgraph.checkpoint.sqlite import SqliteSaver
from langsmith import tracing_context
from pydantic import BaseModel, Field, field_validator

from .core.materials import MAX_UPLOAD, clean_text, parse_material, render_docx
from .workflows.news import News
from .core.store import Conflict, Denied, Store, Unavailable

STATIC = Path(__file__).with_name("static")
ACTIVE = ("queued", "running")
PURPOSES = ("agenda", "record", "correction", "background", "exemplar", "other")


class Attachment(BaseModel):
    id: str
    purpose: Literal["agenda", "record", "correction", "background", "exemplar", "other"]


class Commission(BaseModel):
    request_id: str = Field(min_length=8, max_length=128)
    event: str = Field(min_length=1)
    nature: Literal["开放", "闭门"]
    target: str = ""
    style: Literal["活泼", "一般", "严肃"] = "一般"
    party: Literal["是", "否"] = "否"
    technical: Literal["专业", "普世"] = "专业"
    focus: Literal["务虚", "务虚并有观点", "务实"] = "务虚并有观点"
    details: str = ""
    attachments: list[Attachment] = Field(default_factory=list)

    @field_validator("event")
    @classmethod
    def meaningful_event(cls, value):
        if not value.strip():
            raise ValueError("Enter an activity name.")
        return value.strip()


class Supplement(BaseModel):
    request_id: str = Field(min_length=8, max_length=128)
    response: str
    answer: str = ""
    target: str | None = None
    attachments: list[Attachment] = Field(default_factory=list)


class Worker:
    def __init__(self, store, provider_factory):
        self.store = store
        self.provider_factory = provider_factory
        self.stop = threading.Event()
        self.wake = threading.Event()

    def process(self, graph, run_id):
        route = {"configurable": {"thread_id": run_id}}
        if self.store.run(run_id)["status"] not in ACTIVE:
            return
        current = graph.get_state(route)
        inputs = None if current.next else {"run": run_id, "route": "select"}
        with tracing_context(enabled=False):
            graph.invoke(inputs, route, durability="sync")

    def start(self, lock):
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        self.thread = threading.Thread(target=self.loop, name="govwriter", daemon=True)
        self.thread.start()

    def loop(self):
        with SqliteSaver.from_conn_string(str(self.store.root / "checkpoints.sqlite")) as saver:
            while not self.stop.is_set():
                with self.store.connect() as db:
                    row = db.execute("SELECT id FROM runs WHERE status IN ('queued','running') "
                                     "AND stage!='needs_recovery' ORDER BY created LIMIT 1").fetchone()
                if not row:
                    self.wake.wait(0.5)
                    self.wake.clear()
                    continue
                try:
                    graph = News(self.store, self.provider_factory()).compile(saver)
                    self.process(graph, row["id"])
                except (ValueError, OSError, RuntimeError, KeyError, sqlite3.Error) as exc:
                    with self.store.write() as db:
                        db.execute("UPDATE runs SET stage='needs_recovery' WHERE id=? "
                                   "AND status IN ('queued','running')", (row["id"],))
                    with (self.store.root / "worker-errors.jsonl").open("a") as log:
                        log.write(json.dumps({"run": row["id"], "error": type(exc).__name__,
                                              "time": time.time()}) + "\n")


def make_app(root: Path, provider_factory=lambda: None):
    store = Store(root)
    worker = Worker(store, provider_factory)

    @asynccontextmanager
    async def lifespan(_):
        with (root / "worker.lock").open("a") as lock:
            worker.start(lock)
            try:
                yield
            finally:
                worker.stop.set()
                worker.wake.set()
                worker.thread.join()

    app = FastAPI(title="稿主任", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.store = store

    @app.middleware("http")
    async def loopback(request, call_next):
        allowed = {"127.0.0.1", "localhost", "::1"}
        if request.url.hostname not in allowed or not request.client or request.client.host not in allowed:
            return JSONResponse({"detail": "Only the isolated local workspace is available."}, status_code=403)
        if request.method not in ("GET", "HEAD"):
            origin = request.headers.get("origin")
            if (origin and origin != str(request.base_url).rstrip("/")) or request.headers.get("sec-fetch-site") == "cross-site":
                return JSONResponse({"detail": "Invalid local request origin."}, status_code=403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; base-uri 'none'"
        return response

    @app.exception_handler(Conflict)
    async def conflict(_, exc):
        return JSONResponse({"detail": str(exc)}, status_code=409)

    @app.exception_handler(Denied)
    async def denied(_, exc):
        return JSONResponse({"detail": str(exc)}, status_code=403)

    @app.exception_handler(Unavailable)
    async def unavailable(_, exc):
        return JSONResponse({"detail": str(exc)}, status_code=503)

    @app.exception_handler(ValueError)
    async def invalid(_, exc):
        return JSONResponse({"detail": str(exc)}, status_code=422)

    def identity(request: Request):
        key = request.cookies.get("govwriter_local", "")
        header = request.headers.get("authorization", "")
        if header.startswith("Bearer "):
            key = header.removeprefix("Bearer ")
        return store.authenticate(key)

    @app.get("/")
    def index():
        return FileResponse(STATIC / "index.html")

    @app.get("/app.js")
    def js():
        return FileResponse(STATIC / "app.js", media_type="text/javascript")

    @app.get("/app.css")
    def css():
        return FileResponse(STATIC / "app.css", media_type="text/css")

    @app.get("/govwriter-wordmark.png")
    def wordmark():
        return FileResponse(STATIC / "govwriter-wordmark.png", media_type="image/png")

    @app.get("/govwriter-icon.png")
    def icon():
        return FileResponse(STATIC / "govwriter-icon.png", media_type="image/png")

    @app.post("/api/sign-in")
    def sign_in(token: str = Form()):
        actor = store.authenticate(token)
        response = JSONResponse({"certificate": actor})
        response.set_cookie("govwriter_local", token, httponly=True, samesite="strict", path="/api")
        return response

    @app.post("/api/assets", status_code=201)
    def upload(file: UploadFile = File(), actor=Depends(identity)):
        name = Path(file.filename or "").name
        raw = file.file.read(MAX_UPLOAD + 1)
        if len(raw) > MAX_UPLOAD:
            raise HTTPException(413, "Upload exceeds the 50 MB limit.")
        try:
            spans = parse_material(name, raw)
            failure = None if spans else "材料没有可读的原生文本。"
        except ValueError as exc:
            spans, failure = None, str(exc)
        return store.upload(actor, name, raw, spans, failure)

    @app.delete("/api/assets/{asset_id}")
    def remove_asset(asset_id: str, actor=Depends(identity)):
        with store.write() as db:
            store.scopes(db, actor)
            row = db.execute("UPDATE raw_assets SET removed=1 WHERE owner=? AND id=?", (actor, asset_id))
            if row.rowcount != 1:
                raise Denied("Attachment is unavailable.")
        return {"id": asset_id}

    @app.post("/api/runs", status_code=202)
    def admit(comm: Commission, actor=Depends(identity)):
        body = comm.model_dump(exclude={"request_id"})
        run_id = store.admit(actor, comm.request_id, body)
        worker.wake.set()
        return {"run": run_id}

    @app.post("/api/supplements", status_code=202)
    def supplement(reply: Supplement, actor=Depends(identity)):
        if not (reply.answer.strip() or reply.attachments or reply.target):
            raise ValueError("Enter an answer, a length, or an attachment.")
        body = reply.model_dump(exclude={"request_id", "response"})
        run_id = store.admit(actor, reply.request_id, body, reply.response)
        worker.wake.set()
        return {"run": run_id}

    @app.get("/api/runs")
    def list_runs(actor=Depends(identity)):
        with store.connect() as db:
            return [dict(row) for row in db.execute(
                "SELECT r.id,r.status,r.stage,w.name FROM runs r JOIN work_items w ON w.id=r.item "
                "WHERE r.owner=? ORDER BY r.created DESC", (actor,)
            )]

    @app.get("/api/runs/{run_id}")
    def get_run(run_id: str, actor=Depends(identity)):
        run = store.run(run_id, actor)
        with store.connect() as db:
            row = db.execute("SELECT id,kind,body FROM responses WHERE run=?", (run_id,)).fetchone()
            ver = db.execute("SELECT id,number FROM versions WHERE run=?", (run_id,)).fetchone()
        return {"run": run_id, "item": run["item"], "status": run["status"], "stage": run["stage"],
                "previous": run["previous"],
                "response": {**dict(row), "body": store.read(row["body"]) if row["body"] else None} if row else None,
                "version": dict(ver) if ver else None}

    @app.post("/api/runs/{run_id}/retry")
    def retry(run_id: str, actor=Depends(identity)):
        store.run(run_id, actor)
        with store.write() as db:
            db.execute("UPDATE runs SET stage='resume' WHERE id=? AND owner=? "
                       "AND status IN ('queued','running') AND stage='needs_recovery'", (run_id, actor))
        worker.wake.set()
        return get_run(run_id, actor)

    @app.post("/api/runs/{run_id}/cancel")
    def cancel(run_id: str, actor=Depends(identity)):
        store.terminal(run_id, "notice", "用户已取消本次生成。", actor=actor, status="cancelled")
        return get_run(run_id, actor)

    def approved_version(version, actor):
        with store.connect() as db:
            store.scopes(db, actor)
            row = db.execute("SELECT v.*,r.pack FROM versions v JOIN runs r ON r.id=v.run "
                             "WHERE v.id=? AND r.owner=?", (version, actor)).fetchone()
            if not row:
                raise Denied("The version is unavailable.")
            store.asset_pack(db, actor, row["pack"])
            article = store.read(row["article"])
        return row, article

    @app.get("/api/versions/{version}")
    def read_version(version: str, actor=Depends(identity)):
        row, article = approved_version(version, actor)
        return {"id": version, "number": row["number"], **article}

    @app.get("/api/versions/{version}/copy")
    def copy_version(version: str, actor=Depends(identity)):
        _, article = approved_version(version, actor)
        return Response(clean_text(article), media_type="text/plain")

    @app.get("/api/versions/{version}/word")
    def word(version: str, actor=Depends(identity)):
        _, article = approved_version(version, actor)
        return Response(render_docx(article), media_type=(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ), headers={"Content-Disposition": 'attachment; filename="manuscript.docx"'})

    return app
