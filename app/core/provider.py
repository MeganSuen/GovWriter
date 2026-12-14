"""Bounded provider dispatch and persisted visible-response recovery."""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
import json
from typing import Protocol

import httpx

from .store import Conflict, Denied, Unavailable, canonical, new_id, now, sha


class Incomplete(Unavailable):
    pass


@dataclass
class Receipt:
    finish: str | None
    done: bool
    usage: dict | None
    problem: str | None = None


class Provider(Protocol):
    def request(self, duty: str, messages: list[dict], live_input: dict) -> dict: ...
    def stream(self, payload: dict, visible: Callable[[str], None]) -> Receipt: ...


class HttpProvider:
    """Opt-in transport. A private trial contract supplies every outbound limit."""

    def __init__(self, contract: dict, credential: Callable[[], str]):
        self.contract = contract
        self.credential = credential
        endpoint = httpx.URL(contract["endpoint"])
        if endpoint.scheme != "https" and not (endpoint.scheme == "http" and endpoint.host in {"127.0.0.1", "::1"}):
            raise ValueError("Use an approved HTTPS or local loopback endpoint.")
        if endpoint.userinfo or endpoint.query or endpoint.fragment:
            raise ValueError("Invalid approved endpoint.")
        if not contract.get("decision") or not contract.get("approved_runs"):
            raise Denied("No model dispatch has been authorized.")
        if not isinstance(contract.get("max_calls"), int) or contract["max_calls"] < 1:
            raise Denied("A total actual-call limit is required.")
        if not Decimal(str(contract["max_fee_cny"])).is_finite() or Decimal(str(contract["max_fee_cny"])) < 0:
            raise Denied("An actual fee ceiling is required.")
        roles = contract.get("roles")
        if not isinstance(roles, dict) or not roles or set(roles) - {"prepare", "writer"}:
            raise Denied("An explicit grant is required for each enabled model role.")
        for limits in roles.values():
            if not all(0 < limits[key] <= contract["max_active_seconds"] for key in
                       ("connect_seconds", "idle_seconds", "absolute_seconds")):
                raise Denied("Role and aggregate time ceilings must be explicit.")
            cost = Decimal(str(limits["reserve_cny"]))
            if not cost.is_finite() or cost < 0:
                raise Denied("An explicit worst-case charge is required per call.")

    def eligible_knowledge(self, item, pack, digest):
        approval = self.contract["approved_runs"].get(item)
        if not approval or approval["pack"] != pack:
            return False
        return all(digest in approval["input_digests"].get(duty, ()) for duty in ("prepare", "writer"))

    def request(self, duty, messages, live_input):
        request_rules = self.contract["roles"].get(duty)
        if request_rules is None:
            raise Denied("This model role does not have a trial grant.")
        approved = self.contract["approved_runs"].get(live_input["item"])
        if not approved or approved["pack"] != live_input["pack"]:
            raise Denied("The work item and package are outside this trial.")
        if sha(canonical(messages).encode()) not in approved["message_hashes"].get(duty, ()):
            allowed = approved["input_digests"].get(duty)
            if not allowed:
                raise Denied("This model role does not have a reviewed input envelope.")
            if not set(live_input["input_digests"]) <= set(allowed) or (
                duty == "writer" and not approved.get("allow_derived_preparation")
            ):
                raise Denied("This payload contains unapproved material or knowledge.")
        payload = {"model": request_rules["model"], "messages": messages,
                   "max_tokens": request_rules["max_tokens"], "stream": True,
                   "stream_options": {"include_usage": True}, **request_rules.get("provider_parameters", {})}
        if set(request_rules.get("provider_parameters", {})) - {
            "thinking", "reasoning_effort", "temperature", "response_format", "top_p"
        }:
            raise Denied("Trial settings attempted to replace a protected dispatch field.")
        wire = canonical(payload)
        if len(wire.encode()) > request_rules["max_request_bytes"]:
            raise Denied("The request exceeds the reviewed context bound.")
        return {"endpoint": self.contract["endpoint"], "role": duty, "body": wire,
                "decision": self.contract["decision"], "reserve_cny": str(request_rules["reserve_cny"]),
                "absolute_seconds": request_rules["absolute_seconds"]}

    def repeat(self, payload, attempt, run):
        entry = self.contract.get("repeats", {}).get(run, {}).get(attempt["duty"])
        if (
            not entry or entry["prior"] != attempt["id"] or not entry["reason"].strip()
            or attempt["ordinal"] != 1 or not entry["accept_uncertain_charge"]
        ):
            return None
        body = json.loads(payload["body"])
        if not body["max_tokens"] < entry["max_tokens"] <= self.contract["roles"][attempt["duty"]]["retry_max_tokens"]:
            return None
        fee = Decimal(str(entry["reserve_cny"]))
        if fee < Decimal(payload["reserve_cny"]):
            raise Denied("The repeat reservation cannot discount the original uncertainty.")
        body["max_tokens"] = entry["max_tokens"]
        if len(canonical(body).encode()) > self.contract["roles"][attempt["duty"]]["max_request_bytes"]:
            raise Denied("The repeat request exceeds the reviewed context bound.")
        return {**payload, "body": canonical(body), "reserve_cny": str(fee),
                "repeat_of": attempt["id"], "repeat_reason": entry["reason"]}

    def _require_trial_window(self):
        try:
            trial_end = datetime.fromisoformat(self.contract["trial_not_after"])
            call_end = datetime.fromisoformat(self.contract["valid_until"])
        except (KeyError, TypeError, ValueError) as exc:
            raise Denied("Explicit trial and call deadlines are required.") from exc
        if trial_end.tzinfo is None or call_end.tzinfo is None:
            raise Denied("Trial and call deadlines require explicit time zones.")
        if datetime.now(timezone.utc) >= min(trial_end, call_end):
            raise Denied("Trial permission has expired.")

    def authorize_send(self, db, store, payload):
        self._require_trial_window()
        sent = []
        for row in db.execute("SELECT request FROM attempts WHERE state!='prepared'"):
            prior = store.read(row["request"])
            if prior.get("decision") == payload["decision"]:
                sent.append(prior)
        planned = [*sent, payload]
        if len(planned) > self.contract["max_calls"]:
            raise Unavailable("The approved trial call allowance is exhausted.")
        if sum(Decimal(r["reserve_cny"]) for r in planned) > Decimal(str(self.contract["max_fee_cny"])):
            raise Unavailable("The worst-case trial fee would exceed the approved ceiling.")
        if sum(r["absolute_seconds"] for r in planned) > self.contract["max_active_seconds"]:
            raise Unavailable("The trial active time allowance is exhausted.")

    def stream(self, payload, visible):
        return asyncio.run(self._stream(payload, visible))

    async def _stream(self, payload, visible):
        self._require_trial_window()
        limits = self.contract["roles"][payload["role"]]
        timeout = httpx.Timeout(limits["idle_seconds"], connect=limits["connect_seconds"])
        finish, done, usage = None, False, None
        key = self.credential()
        headers = {"Content-Type": "application/json"}
        if key:
            headers["Authorization"] = f"Bearer {key}"
        problem = None
        try:
            async with asyncio.timeout(limits["absolute_seconds"]):
                async with httpx.AsyncClient(timeout=timeout, trust_env=False, follow_redirects=False) as client:
                    async with client.stream("POST", payload["endpoint"], content=payload["body"].encode(),
                                             headers=headers) as response:
                        response.raise_for_status()
                        async for line in response.aiter_lines():
                            if not line.startswith("data:"):
                                continue
                            data = line[5:].strip()
                            if data == "[DONE]":
                                done = True
                                break
                            msg = json.loads(data)
                            if msg.get("usage"):
                                usage = {k: v for k, v in msg["usage"].items() if isinstance(v, (int, float, dict))}
                            for choice in msg.get("choices", []):
                                content = choice.get("delta", {}).get("content")
                                if content:
                                    visible(content)
                                finish = choice.get("finish_reason") or finish
        except (TimeoutError, httpx.HTTPError, ValueError) as exc:
            problem = type(exc).__name__
        return Receipt(finish, done, usage, problem)


def _latest(store, run_id, duty):
    with store.connect() as db:
        return db.execute("SELECT * FROM attempts WHERE run=? AND duty=? ORDER BY ordinal DESC LIMIT 1",
                          (run_id, duty)).fetchone()


def _new_attempt(store, run_id, duty, manifest, payload, prior=None):
    ref, identity = store.save(payload), new_id()
    with store.write() as db:
        store.active(db, run_id)
        db.execute("INSERT INTO attempts(id,run,duty,manifest,request,ordinal,previous,state,created)"
                   " VALUES(?,?,?,?,?,?,?,'prepared',?)",
                   (identity, run_id, duty, manifest, ref, 2 if prior else 1, prior, now()))
    return _latest(store, run_id, duty)


def invoke(store, run_id, duty, provider, messages, context, parse, manifest=None):
    """Use stored output or recover local acceptance before any external send."""
    attempt = _latest(store, run_id, duty)
    if result := recover_local(store, run_id, duty, parse):
        return result
    if attempt and attempt["state"] == "unusable":
        if isinstance(provider, HttpProvider):
            base = provider.request(duty, messages, context)
            repeat = provider.repeat(base, attempt, run_id)
            if repeat is not None:
                attempt = _new_attempt(store, run_id, duty, manifest, repeat, attempt["id"])
        if attempt["state"] == "unusable":
            raise Incomplete("No complete response is recorded; external resend is not authorized.")
    if not attempt:
        if provider is None:
            raise Unavailable("Model authorization is pending.")
        payload = provider.request(duty, messages, context)
        attempt = _new_attempt(store, run_id, duty, manifest, payload)
    identity = attempt["id"]
    if attempt["state"] == "prepared":
        if provider is None:
            raise Unavailable("Model authorization is pending.")
        payload = provider.request(duty, messages, context)
        if attempt["ordinal"] == 2 and isinstance(provider, HttpProvider):
            with store.connect() as db:
                prior = db.execute("SELECT * FROM attempts WHERE id=?", (attempt["previous"],)).fetchone()
            payload = provider.repeat(payload, prior, run_id)
        if payload is None or store.save(payload) != attempt["request"]:
            raise Conflict("The prepared request is no longer the authorized request.")
        with store.write() as db:
            store.active(db, run_id)
            if isinstance(provider, HttpProvider):
                provider.authorize_send(db, store, payload)
            changed = db.execute("UPDATE attempts SET state='possibly_sent' WHERE id=? AND state='prepared'",
                                 (identity,))
            if changed.rowcount != 1:
                raise Conflict("The request had already been dispatched.")

        def persist(part):
            if not isinstance(part, str):
                raise ValueError("Invalid visible response delta.")
            with store.write() as db:
                db.execute("UPDATE attempts SET visible=visible||? WHERE id=? AND state='possibly_sent'", (part, identity))

        try:
            receipt = provider.stream(payload, persist)
        except (httpx.HTTPError, ValueError) as exc:
            receipt = Receipt(None, False, None, type(exc).__name__)
        with store.write() as db:
            db.execute("UPDATE attempts SET state='received',receipt=? WHERE id=? AND state='possibly_sent'",
                       (store.save(vars(receipt)), identity))
    return _accept_saved(store, run_id, identity, parse)


def dispatched_messages(store, run_id, duty):
    """Read the immutable messages for work that could already have left this host."""
    attempt = _latest(store, run_id, duty)
    if not attempt or attempt["state"] == "prepared":
        return None
    request = store.read(attempt["request"])
    return (json.loads(request["body"]) if "body" in request else request)["messages"]


def recover_local(store, run_id, duty, parse):
    """Read or accept durable output using the original request's parsing context."""
    attempt = _latest(store, run_id, duty)
    if not attempt or attempt["state"] not in {"accepted", "possibly_sent", "received"}:
        return None
    if attempt["state"] == "accepted":
        return store.read(attempt["output"]), dict(attempt)
    return _accept_saved(store, run_id, attempt["id"], parse)


def _accept_saved(store, run_id, identity, parse):
    failure = None
    with store.write() as db:
        store.active(db, run_id)
        row = db.execute("SELECT * FROM attempts WHERE id=?", (identity,)).fetchone()
        if row["state"] == "accepted":
            return store.read(row["output"]), dict(row)
        if row["state"] not in {"possibly_sent", "received"}:
            raise Conflict("The durable model attempt changed during recovery.")
        receipt = store.read(row["receipt"]) if row["receipt"] else {"finish": None, "done": False, "usage": None}
        try:
            if receipt["finish"] in {"length", "content_filter", "tool_calls"}:
                raise ValueError("The visible response is not known to be complete.")
            result = parse(row["visible"], receipt)
        except (ValueError, TypeError, KeyError) as exc:
            failure = exc
            db.execute("UPDATE attempts SET state='unusable' WHERE id=?", (identity,))
        else:
            ref = store.save(result)
            db.execute("UPDATE attempts SET state='accepted',output=? WHERE id=?", (ref, identity))
    if failure:
        raise Incomplete("No complete response is recorded; external resend is not authorized.") from failure
    return result, {**dict(row), "output": ref}
