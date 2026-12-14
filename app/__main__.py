"""Local service and explicit governance commands."""

import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess

import uvicorn

from .app import make_app
from .core.knowledge import BANK, POLITICS, approved_release
from .core.provider import HttpProvider
from .core.store import REQUIRED, OPTIONAL, Store, sha


def main():
    os.umask(0o077)
    cli = argparse.ArgumentParser()
    cli.add_argument("--data", type=Path, required=True)
    commands = cli.add_subparsers(dest="command", required=True)
    serve = commands.add_parser("serve")
    serve.add_argument("--port", type=int, default=8765)
    issue = commands.add_parser("issue")
    issue.add_argument("--dept-tech-finance", action="store_true")
    issue.add_argument("--output", type=Path, required=True)
    prepare = commands.add_parser("propose")
    prepare.add_argument("slot", choices=tuple(REQUIRED | OPTIONAL))
    prepare.add_argument("input", type=Path)
    decide = commands.add_parser("approve")
    decide.add_argument("proposal")
    decide.add_argument("digest")
    decide.add_argument("--decision", required=True)
    release = commands.add_parser("release")
    release.add_argument("proposal", nargs="+")
    args = cli.parse_args()
    root = args.data.resolve(strict=True)
    store = Store(root)
    if args.command == "serve":
        def credential(contract):
            mode = contract["credential"]
            endpoint = contract["endpoint"]
            if mode == "local-none" and endpoint.startswith(("http://127.0.0.1:", "http://[::1]:")):
                return ""
            if mode == "deepseek-model" and endpoint in {
                "https://api.deepseek.com/chat/completions", "https://api.deepseek.com/v1/chat/completions"
            }:
                result = subprocess.run(
                    ["security", "find-generic-password", "-s", "GovWriter-DeepSeek-API-Key", "-w"],
                    capture_output=True, text=True, check=False,
                )
                if result.returncode == 0 and result.stdout.strip():
                    return result.stdout.strip()
            raise ValueError("The approved model credential is unavailable.")

        def provider():
            policy = root / "approved-model-trial.json"
            if policy.is_file():
                contract = json.loads(policy.read_bytes())
                return HttpProvider(contract, lambda: credential(contract))
            return None
        uvicorn.run(make_app(root, provider), host="127.0.0.1", port=args.port, proxy_headers=False)
    elif args.command == "issue":
        output = args.output.absolute()
        if not output.parent.resolve(strict=True).is_relative_to(root):
            cli.error("Credential output must be in the private data root.")
        scopes = ["institution_shared"]
        if args.dept_tech_finance:
            scopes.append("dept_tech_finance")
        token = secrets.token_urlsafe(48)
        with output.open("x") as file:
            identity = store.issue(scopes, sha(token.encode()))
            file.write(token + "\n")
        print(json.dumps({"certificate": identity, "scope": scopes, "credential_file": str(output)}))
    elif args.command == "propose":
        scope = (REQUIRED | OPTIONAL)[args.slot]
        if args.slot.startswith("kb_"):
            known = POLITICS if args.slot == "kb_politics" else BANK
            approved = json.loads((root / "kb-roots.json").read_bytes())[known]
            if args.input.absolute() != Path(approved["final"]):
                cli.error("The requested FINAL is outside the approved local scope.")
            payload = approved_release(args.input, known)
            if payload["manifest_sha256"] != approved["manifest_sha256"]:
                cli.error("This external release differs from the Owner-reviewed identity.")
        else:
            value = json.loads(args.input.read_bytes())
            if not value.get("text") or not value.get("provenance"):
                cli.error("Rule proposals require the actual text and its approved source provenance.")
            payload = value
        print(json.dumps(store.propose(args.slot, scope, payload), ensure_ascii=False))
    elif args.command == "approve":
        store.decide(args.proposal, args.digest, args.decision)
    elif args.command == "release":
        print(store.release(args.proposal))


if __name__ == "__main__":
    main()
