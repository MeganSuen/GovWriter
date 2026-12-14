"""The durable business records and the single complete-version transaction."""

import hashlib
import json
import os
import sqlite3
import tempfile
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pathlib import Path

from .materials import event_source


class Conflict(ValueError):
    pass


class Denied(ValueError):
    pass


class Unavailable(ValueError):
    pass


def canonical(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def new_id() -> str:
    return uuid.uuid4().hex


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


SCHEMA = """
CREATE TABLE IF NOT EXISTS certificates (
 id TEXT PRIMARY KEY, verifier TEXT NOT NULL UNIQUE, scopes TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS work_items (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES certificates(id), name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS raw_assets (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES certificates(id), name TEXT NOT NULL,
 original TEXT NOT NULL, snapshot TEXT, error TEXT, removed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS proposals (
 id TEXT PRIMARY KEY, slot TEXT NOT NULL, base TEXT, scope TEXT NOT NULL,
 content TEXT NOT NULL, status TEXT NOT NULL, decision TEXT,
 released_pack TEXT REFERENCES pack_versions(id)
);
CREATE TABLE IF NOT EXISTS pack_versions (
 id TEXT PRIMARY KEY, parent TEXT REFERENCES pack_versions(id), assets TEXT NOT NULL,
 revoked INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS domain_assets (
 id TEXT PRIMARY KEY, slot TEXT NOT NULL, scope TEXT NOT NULL, content TEXT NOT NULL,
 proposal TEXT NOT NULL UNIQUE REFERENCES proposals(id), created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS current_pack (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1), id TEXT NOT NULL REFERENCES pack_versions(id)
);
CREATE TABLE IF NOT EXISTS runs (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES certificates(id),
 item TEXT NOT NULL REFERENCES work_items(id), request_key TEXT NOT NULL, intent TEXT NOT NULL,
 input_ref TEXT NOT NULL, pack TEXT NOT NULL REFERENCES pack_versions(id),
 previous TEXT REFERENCES runs(id), base TEXT REFERENCES versions(id),
 status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed','cancelled')),
 stage TEXT NOT NULL, rqs TEXT, created TEXT NOT NULL, completed TEXT,
 UNIQUE(owner,request_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS active_writer ON runs(item) WHERE status IN ('queued','running');
CREATE TABLE IF NOT EXISTS stages (
 run TEXT NOT NULL REFERENCES runs(id), duty TEXT NOT NULL, result TEXT NOT NULL,
 PRIMARY KEY(run,duty)
);
CREATE TABLE IF NOT EXISTS manifests (
 id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs(id),
 ordinal INTEGER NOT NULL CHECK(ordinal IN (1,2)), prior TEXT REFERENCES manifests(id),
 payload TEXT NOT NULL, UNIQUE(run,ordinal),
 CHECK((ordinal=1 AND prior IS NULL) OR (ordinal=2 AND prior IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS attempts (
 id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs(id), duty TEXT NOT NULL,
 manifest TEXT REFERENCES manifests(id), request TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal IN (1,2)), previous TEXT REFERENCES attempts(id),
 state TEXT NOT NULL, visible TEXT NOT NULL DEFAULT '', receipt TEXT, output TEXT,
 created TEXT NOT NULL, UNIQUE(run,duty,ordinal),
 CHECK((ordinal=1 AND previous IS NULL) OR (ordinal=2 AND previous IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS responses (
 id TEXT PRIMARY KEY, run TEXT NOT NULL UNIQUE REFERENCES runs(id),
 kind TEXT NOT NULL CHECK(kind IN ('clarification','complete_artifact','notice')),
 body TEXT, lineage TEXT
);
CREATE TABLE IF NOT EXISTS versions (
 id TEXT PRIMARY KEY, run TEXT NOT NULL UNIQUE REFERENCES runs(id),
 response TEXT NOT NULL UNIQUE REFERENCES responses(id), item TEXT NOT NULL REFERENCES work_items(id),
 parent TEXT REFERENCES versions(id), number INTEGER NOT NULL, article TEXT NOT NULL,
 manifest TEXT NOT NULL REFERENCES manifests(id), producer TEXT NOT NULL REFERENCES attempts(id),
 created TEXT NOT NULL, UNIQUE(item,number)
);
"""

BATCH_END = datetime(2026, 12, 31, 23, 59, tzinfo=ZoneInfo("Asia/Shanghai"))

REQUIRED = {
    "kb_business": "institution_shared",
    "kb_politics": "institution_shared",
    "writing_guide": "institution_shared",
    "product_rule:govwriter_news": "institution_shared",
    "delivery_gate": "institution_shared",
}
OPTIONAL = {"kb_business:dept_tech_finance": "dept_tech_finance"}


class Store:
    def __init__(self, root: Path):
        self.root = root.resolve(strict=True)
        self.content = self.root / "artifacts"
        self.content.mkdir(mode=0o700, exist_ok=True)
        self.db = self.root / "business.sqlite"
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(SCHEMA)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.db, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA synchronous=FULL")
        try:
            yield db
        finally:
            db.close()

    @contextmanager
    def write(self):
        with self.connect() as db, db:
            db.execute("BEGIN IMMEDIATE")
            yield db

    def save_bytes(self, body: bytes) -> str:
        ref = sha(body)
        target = self.content / ref
        if not target.exists():
            with tempfile.NamedTemporaryFile(dir=self.content, delete=False) as tmp:
                temporary = Path(tmp.name)
                try:
                    tmp.write(body)
                    tmp.flush()
                    os.fsync(tmp.fileno())
                    try:
                        os.link(temporary, target)
                    except FileExistsError:
                        pass
                    directory = os.open(self.content, os.O_RDONLY)
                    try:
                        os.fsync(directory)
                    finally:
                        os.close(directory)
                finally:
                    temporary.unlink()
        self.read_bytes(ref)
        return ref

    def read_bytes(self, ref: str) -> bytes:
        if len(ref) != 64 or any(c not in "0123456789abcdef" for c in ref):
            raise ValueError("Invalid artifact reference.")
        body = (self.content / ref).read_bytes()
        if sha(body) != ref:
            raise OSError("Saved artifact does not match its digest.")
        return body

    def save(self, value) -> str:
        return self.save_bytes(canonical(value).encode())

    def read(self, ref: str):
        return json.loads(self.read_bytes(ref))

    def issue(self, scopes: list[str], verifier: str) -> str:
        if sorted(set(scopes)) not in (["institution_shared"], ["dept_tech_finance", "institution_shared"]):
            raise ValueError("Invalid certificate scope.")
        identity = new_id()
        with self.write() as db:
            db.execute("INSERT INTO certificates(id,verifier,scopes) VALUES(?,?,?)",
                       (identity, verifier, canonical(scopes)))
        return identity

    def authenticate(self, token: str) -> str:
        with self.connect() as db:
            row = db.execute("SELECT id FROM certificates WHERE verifier=? AND revoked=0",
                             (sha(token.encode()),)).fetchone()
        if not row:
            raise Denied("Local credential is unavailable.")
        return row["id"]

    def scopes(self, db, actor: str) -> list[str]:
        row = db.execute("SELECT scopes FROM certificates WHERE id=? AND revoked=0", (actor,)).fetchone()
        if not row:
            raise Denied("Certificate is unavailable.")
        return json.loads(row["scopes"])

    def upload(self, actor, name, raw, parsed, error=None):
        original = self.save_bytes(raw)
        snapshot = self.save(parsed) if parsed else None
        identity = new_id()
        with self.write() as db:
            self.scopes(db, actor)
            db.execute("INSERT INTO raw_assets(id,owner,name,original,snapshot,error) VALUES(?,?,?,?,?,?)",
                       (identity, actor, name, original, snapshot, error))
        return {"id": identity, "name": name, "parsed": bool(snapshot), "error": error}

    def sources(self, db, actor, refs):
        out = []
        seen = set()
        for info in refs:
            asset_id = info["id"]
            if asset_id in seen:
                raise ValueError("Duplicate attachment.")
            seen.add(asset_id)
            row = db.execute("SELECT * FROM raw_assets WHERE id=? AND owner=? AND removed=0",
                             (asset_id, actor)).fetchone()
            if not row:
                raise Denied("Attachment is unavailable.")
            out.append({**dict(row), "purpose": info["purpose"]})
        return out

    def enrolled_sources(self, db, run, form=None, attachments=None):
        """Read the exact admitted material independently of the preparation plan."""
        if form is None:
            form = self.read(run["input_ref"])
        if attachments is None:
            attachments = self.sources(db, run["owner"], form["attachments"])
        evidence = []
        for asset in attachments:
            if not asset["snapshot"]:
                continue
            for i, span in enumerate(self.read(asset["snapshot"]), 1):
                evidence.append({"ref": f"{asset['id']}:{i}", "kind": "upload",
                                 "purpose": asset["purpose"], "name": asset["name"], **span})
        for i, answer in enumerate(form.get("answers", []), 1):
            if not answer["text"].strip():
                continue
            prior = db.execute(
                "SELECT s.result FROM responses r JOIN stages s ON s.run=r.run AND s.duty='prepared' "
                "WHERE r.id=?", (answer["response"],)
            ).fetchone()
            questions = self.read(prior["result"])["plan"].get("questions", []) if prior else []
            entry = {"ref": f"reply:{i}", "kind": "answer", "text": answer["text"]}
            if len(questions) == 1 and isinstance(questions[0], dict):
                entry["question_fact"] = questions[0]["fact"]
            evidence.append(entry)
        for key in ("event", "details"):
            if form.get(key, "").strip():
                evidence.append({"ref": f"form:{key}", "kind": "form", "text": form[key]})
        return evidence

    def asset_pack(self, db, actor, pack_id):
        scopes = self.scopes(db, actor)
        row = db.execute("SELECT assets FROM pack_versions WHERE id=? AND revoked=0", (pack_id,)).fetchone()
        if not row:
            raise Unavailable("The approved knowledge package is unavailable.")
        assets = json.loads(row["assets"])
        required = REQUIRED | (OPTIONAL if "dept_tech_finance" in scopes else {})
        if any(slot not in assets for slot in required):
            raise Unavailable("An approved package contribution is unavailable.")
        loaded = {}
        for slot, identity in assets.items():
            asset = db.execute("SELECT * FROM domain_assets WHERE id=?", (identity,)).fetchone()
            if not asset or asset["slot"] != slot or asset["scope"] != (REQUIRED | OPTIONAL).get(slot):
                raise Conflict("An invalid asset is linked in the approved package.")
            if asset["scope"] in scopes:
                loaded[slot] = self.read(asset["content"])
        return loaded

    def propose(self, slot, scope, payload):
        if (REQUIRED | OPTIONAL).get(slot) != scope or not payload:
            raise ValueError("The slot and scope do not match.")
        ref = self.save(payload)
        proposal = new_id()
        with self.write() as db:
            base = db.execute("SELECT id FROM current_pack").fetchone()
            db.execute("INSERT INTO proposals VALUES(?,?,?,?,?,'pending',NULL,NULL)",
                       (proposal, slot, base["id"] if base else None, scope, ref))
        return {"id": proposal, "slot": slot, "sha256": ref}

    def decide(self, proposal, digest, evidence):
        if not evidence.strip():
            raise ValueError("An actual Owner decision reference is required.")
        with self.write() as db:
            cur = db.execute("UPDATE proposals SET status='approved',decision=? "
                             "WHERE id=? AND content=? AND status='pending'", (evidence, proposal, digest))
            if cur.rowcount != 1:
                raise Conflict("The reviewed proposal identity changed.")

    def release(self, proposal_ids):
        if not proposal_ids or len(proposal_ids) != len(set(proposal_ids)):
            raise Conflict("A complete distinct proposal set is required.")
        with self.write() as db:
            proposals = [db.execute("SELECT * FROM proposals WHERE id=?", (pid,)).fetchone()
                         for pid in proposal_ids]
            if any(not p for p in proposals):
                raise Conflict("The proposal set contains an unknown identity.")
            released = {p["released_pack"] for p in proposals}
            if released != {None}:
                if len(released) == 1 and None not in released:
                    pack = next(iter(released))
                    all_ids = {r[0] for r in db.execute("SELECT id FROM proposals WHERE released_pack=?", (pack,))}
                    if all_ids == set(proposal_ids):
                        return pack
                raise Conflict("The request mixes released or partial publication sets.")
            current = db.execute("SELECT id FROM current_pack").fetchone()
            base = current["id"] if current else None
            if base:
                assets = json.loads(db.execute("SELECT assets FROM pack_versions WHERE id=?", (base,)).fetchone()[0])
            else:
                if db.execute("SELECT 1 FROM pack_versions LIMIT 1").fetchone():
                    raise Conflict("A first publication requires zero version history.")
                assets = {}
            slots = {p["slot"] for p in proposals}
            if len(slots) != len(proposals) or any(p["status"] != "approved" or p["base"] != base for p in proposals):
                raise Conflict("Stale, duplicate, or unapproved proposal.")
            if not set(REQUIRED) <= (slots | assets.keys()):
                raise Conflict("The approved package is incomplete.")
            timestamp = now()
            for proposal in proposals:
                self.read(proposal["content"])
                asset = new_id()
                db.execute("INSERT INTO domain_assets VALUES(?,?,?,?,?,?)",
                           (asset, proposal["slot"], proposal["scope"], proposal["content"], proposal["id"], timestamp))
                assets[proposal["slot"]] = asset
            identity = new_id()
            db.execute("INSERT INTO pack_versions(id,parent,assets,created) VALUES(?,?,?,?)",
                       (identity, base, canonical(assets), timestamp))
            db.execute("INSERT INTO current_pack VALUES(1,?) ON CONFLICT(singleton) DO UPDATE SET id=excluded.id",
                       (identity,))
            db.executemany("UPDATE proposals SET status='released',released_pack=? WHERE id=?",
                           [(identity, pid) for pid in proposal_ids])
            return identity

    def admit(self, actor, request_key, submission, reply_to=None):
        intent = self.save({"submission": submission, "reply_to": reply_to})
        with self.write() as db:
            self.scopes(db, actor)
            replay = db.execute("SELECT id,intent FROM runs WHERE owner=? AND request_key=?",
                                (actor, request_key)).fetchone()
            if replay:
                if replay["intent"] != intent:
                    raise Conflict("This submission identifier already belongs to different input.")
                return replay["id"]
            if datetime.now(timezone.utc) >= BATCH_END:
                raise Unavailable("The approved Batch 1 admission has ended.")
            current = db.execute("SELECT id FROM current_pack").fetchone()
            if not current:
                raise Unavailable("The local writing package is awaiting approval.")
            pack = current["id"]
            previous, base = None, None
            if reply_to:
                old = db.execute("SELECT r.* FROM responses a JOIN runs r ON a.run=r.id "
                                 "WHERE a.id=? AND a.kind='clarification' AND r.owner=?", (reply_to, actor)).fetchone()
                if not old:
                    raise Denied("The question is unavailable.")
                previous, item, base = old["id"], old["item"], old["base"]
                newest = db.execute("SELECT id FROM runs WHERE item=? ORDER BY created DESC LIMIT 1", (item,)).fetchone()
                if newest["id"] != previous:
                    raise Conflict("This work item already has a later action.")
                prior = self.read(old["input_ref"])
                attachments = prior["attachments"] + submission["attachments"]
                self.sources(db, actor, attachments)
                try:
                    self.asset_pack(db, actor, old["pack"])
                except (Unavailable, OSError) as exc:
                    reason = "previous_pack_unreadable" if isinstance(exc, OSError) else "previous_pack_unavailable"
                    if old["pack"] == pack:
                        raise
                else:
                    pack, reason = old["pack"], "previous_pack_retained"
                submission = {**prior, "attachments": attachments,
                              "pack_binding": {"previous": old["pack"], "selected": pack, "reason": reason},
                              "target": submission["target"] if submission["target"] is not None else prior["target"],
                              "answers": [
                    *prior.get("answers", []), {"response": reply_to, "text": submission["answer"]}
                ]}
            else:
                item = new_id()
                self.sources(db, actor, submission["attachments"])
                db.execute("INSERT INTO work_items VALUES(?,?,?)", (item, actor, submission["event"]))
            self.asset_pack(db, actor, pack)
            input_ref = self.save(submission)
            identity = new_id()
            db.execute("INSERT INTO runs(id,owner,item,request_key,intent,input_ref,pack,previous,base,status,stage,created)"
                       " VALUES(?,?,?,?,?,?,?,?,?,'queued','queued',?)",
                       (identity, actor, item, request_key, intent, input_ref, pack, previous, base, now()))
            return identity

    def run(self, run_id, actor=None):
        with self.connect() as db:
            row = db.execute("SELECT * FROM runs WHERE id=?", (run_id,)).fetchone()
            if not row or actor is not None and row["owner"] != actor:
                raise Denied("This task is unavailable.")
            self.scopes(db, row["owner"])
            return dict(row)

    def active(self, db, run_id):
        row = db.execute("SELECT * FROM runs WHERE id=?", (run_id,)).fetchone()
        if not row or row["status"] not in ("queued", "running"):
            raise Conflict("The task has reached its terminal state.")
        self.scopes(db, row["owner"])
        self.asset_pack(db, row["owner"], row["pack"])
        self.sources(db, row["owner"], self.read(row["input_ref"])["attachments"])
        return row

    def stage(self, run_id, duty, result=None):
        if result is None:
            with self.connect() as db:
                row = db.execute("SELECT result FROM stages WHERE run=? AND duty=?", (run_id, duty)).fetchone()
            return self.read(row["result"]) if row else None
        ref = self.save(result)
        with self.write() as db:
            self.active(db, run_id)
            db.execute("INSERT OR IGNORE INTO stages VALUES(?,?,?)", (run_id, duty, ref))
            row = db.execute("SELECT result FROM stages WHERE run=? AND duty=?", (run_id, duty)).fetchone()
            db.execute("UPDATE runs SET status='running',stage=? WHERE id=?", (duty, run_id))
        return self.read(row["result"])

    def freeze_rqs(self, run_id, preparation):
        with self.write() as db:
            row = self.active(db, run_id)
            if row["rqs"]:
                return row["rqs"]
            prior = db.execute("SELECT rqs FROM runs WHERE id=?", (row["previous"],)).fetchone()
            value = self.save({"previous_rqs_id": prior["rqs"] if prior else None, **preparation})
            db.execute("UPDATE runs SET rqs=? WHERE id=? AND rqs IS NULL", (value, run_id))
            return value

    def current_manifest(self, run_id):
        with self.connect() as db:
            row = db.execute("SELECT * FROM manifests WHERE run=? ORDER BY ordinal DESC LIMIT 1", (run_id,)).fetchone()
            if not row:
                raise Conflict("There is no effective selection.")
            return dict(row)

    def manifest(self, run_id, selected, *, prior=None, missing=()):
        with self.write() as db:
            run = self.active(db, run_id)
            ordinal = 2 if prior else 1
            if len({s["ref"] for s in selected}) != len(selected):
                raise Conflict("A frozen selection may not contain duplicate evidence.")
            existing = db.execute("SELECT * FROM manifests WHERE run=? AND ordinal=?", (run_id, ordinal)).fetchone()
            if existing:
                prior_payload = self.read(existing["payload"])
                if prior and (existing["prior"] != prior or prior_payload["selected"] != selected):
                    raise Conflict("A frozen selection cannot be replaced.")
                return dict(existing)
            if not run["rqs"]:
                raise Conflict("Requirements must be frozen first.")
            correction = None
            if prior:
                parent = db.execute("SELECT * FROM manifests WHERE run=? AND ordinal=1 AND id=?",
                                    (run_id, prior)).fetchone()
                if not parent:
                    raise Conflict("The original selection was not found.")
                original = self.read(parent["payload"])["selected"]
                appended = selected[len(original):]
                if not missing or selected[:len(original)] != original or list(missing) != [s["ref"] for s in appended]:
                    raise Conflict("A successor only restores omitted core evidence.")
                # Verify against the admitted source snapshot, independent of model selection.
                old_ids = {s["ref"] for s in original}
                eligible = {s["ref"]: s for s in self.enrolled_sources(db, run) if event_source(s)}
                if set(missing) & old_ids or any(eligible.get(s["ref"]) != s for s in appended):
                    raise Conflict("The successor requires enrolled primary event evidence.")
                correction = {"parent": prior, "parent_sha256": parent["payload"],
                              "restored": list(missing), "before": [s["ref"] for s in original],
                              "after": [s["ref"] for s in selected],
                              "evidence": [{"ref": s["ref"], "sha256": self.save(s)} for s in appended]}
            identity = new_id()
            payload = self.save({"rqs": run["rqs"], "pack": run["pack"], "base": run["base"],
                                 "selected": selected, "selection_correction": correction})
            db.execute("INSERT INTO manifests VALUES(?,?,?,?,?)", (identity, run_id, ordinal, prior, payload))
            return dict(db.execute("SELECT * FROM manifests WHERE id=?", (identity,)).fetchone())

    def terminal(self, run_id, kind, body=None, *, actor=None, status="completed"):
        with self.write() as db:
            row = db.execute("SELECT * FROM runs WHERE id=?", (run_id,)).fetchone()
            if not row or actor is not None and row["owner"] != actor:
                raise Denied("This task is unavailable.")
            if actor:
                self.scopes(db, actor)
            if row["status"] not in ("queued", "running"):
                return
            ref = self.save(body)
            db.execute("INSERT INTO responses VALUES(?,?,?,?,NULL)", (new_id(), run_id, kind, ref))
            db.execute("UPDATE runs SET status=?,stage=?,completed=? WHERE id=?",
                       (status, kind, now(), run_id))

    def finalize(self, run_id, article, manifest, producer, lineage):
        final_ref, lineage_ref = self.save(article), self.save(lineage)
        with self.write() as db:
            previous = db.execute("SELECT id FROM versions WHERE run=?", (run_id,)).fetchone()
            if previous:
                return previous["id"]
            row = self.active(db, run_id)
            active_manifest = db.execute("SELECT * FROM manifests WHERE run=? ORDER BY ordinal DESC LIMIT 1",
                                         (run_id,)).fetchone()
            attempt = db.execute("SELECT * FROM attempts WHERE id=? AND run=? AND duty='writer' AND state='accepted'",
                                 (producer, run_id)).fetchone()
            if not attempt or not active_manifest or manifest != active_manifest["id"]:
                raise Conflict("The submitted production ancestry is unavailable.")
            expected = {"producer": producer, "original": attempt["output"], "producing_manifest": attempt["manifest"],
                        "effective_manifest": manifest, "prompt": attempt["request"], "adopted": final_ref}
            if any(lineage.get(k) != v for k, v in expected.items()):
                raise Conflict("The adopted document ancestry does not match.")
            original = self.read(attempt["output"])
            self.read(attempt["request"])
            parts = [original["title"], *original["paragraphs"]]
            adopted_parts = [article["title"], *article["paragraphs"]]
            for edit in lineage.get("edits", []):
                at = 0 if edit["position"] == "title" else edit["position"]
                start, end = edit["interval"]
                before, after = edit["before"]["value"], edit["after"]["value"]
                if (parts[at] != edit["before_paragraph"] or parts[at][start:end] != before or
                        parts[at][:start] + after + parts[at][end:] != edit["after_paragraph"]):
                    raise Conflict("The saved edit does not match the protected original.")
                parts[at] = edit["after_paragraph"]
            if parts != adopted_parts:
                raise Conflict("The adopted version contains an unaccounted change.")
            number = db.execute("SELECT COALESCE(MAX(number),0)+1 FROM versions WHERE item=?",
                                (row["item"],)).fetchone()[0]
            answer, version, timestamp = new_id(), new_id(), now()
            db.execute("INSERT INTO responses VALUES(?,?, 'complete_artifact',NULL,?)", (answer, run_id, lineage_ref))
            db.execute("INSERT INTO versions VALUES(?,?,?,?,?,?,?,?,?,?)",
                       (version, run_id, answer, row["item"], row["base"], number, final_ref, manifest, producer, timestamp))
            db.execute("UPDATE runs SET status='completed',stage='verified_storage',completed=? WHERE id=?",
                       (timestamp, run_id))
            return version
