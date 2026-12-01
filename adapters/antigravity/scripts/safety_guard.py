#!/usr/bin/env python3
"""Path-scoped PreToolUse safety guard template for Antigravity and Codex-style hosts.

Enforces three core boundaries plus optional machine.json limits:
1. Never read or modify credential files via file tool paths or shell commands.
2. Never run commands that print raw secrets/tokens or execute destructive one-way git/rm operations.
3. Opt-in machine.json controls: allow_local_models (bool) and blocked_paths (list of regexes).

Inspects file tool path arguments only (Path, file_path, path) and never scans edit/write content
bodies, preventing false positives when editing code or docs that mention config filenames.
"""

import json
import os
import re
import sys
from pathlib import Path

PLUGIN_DIR = Path(__file__).resolve().parent.parent
MACHINE_FILE = PLUGIN_DIR / "machine.json"

CRED_PATH_RE = re.compile(
    r"(?:"
    r"~/\.ssh/(?:id_|[^/\s]+\.pem)"
    r"|~/\.aws/(?:credentials|sso|cli)"
    r"|~/\.claude\.json"
    r"|~/\.claude/\.credentials\.json"
    r"|~/\.config/gh/"
    r"|~/\.cache/huggingface/(?:token|stored_tokens)"
    r"|~/\.local/share/opencode/(?:auth\.json|opencode\.db)"
    r"|~/\.ollama/id_"
    r"|~/\.runpod/"
    r"|~/\.modal\.toml"
    r"|~/\.netrc"
    r"|~/\.git-credentials"
    r"|~/Library/Preferences/(?:cloudflare|\.wrangler)/"
    r"|~/\.config/(?:cloudflare|\.wrangler)/"
    r"|(?:^|[/\s\"'])\.env(?:\.(?:local|production|staging))?(?:$|[\s\"';|&)])"
    r"|\.(?:pem|key|p8)(?:$|[\s\"';|&])"
    r")",
    re.IGNORECASE,
)

NAMES_ONLY_CMD_RE = re.compile(r"^\s*(?:ls|stat|test|\[)(?=\s|$)[^;&|`$()<>]*$")

TOKEN_CMD_RE = re.compile(
    r"(?:^|[;&|(`]|\$\()\s*(?:sudo|env|command|time|nohup)?\s*(?:"
    r"gh\s+auth\s+(?:token|status\b[^;&|]*(?:-t\b|--show-token\b))"
    r"|security\s+(?:find-(?:generic|internet)-password\b[^;&|]*\s-[A-Za-z]*[wg]|dump-keychain\b[^;&|]*\s-[A-Za-z]*d)"
    r"|pbpaste\b"
    r"|wrangler\b[^;&|]*auth\s+token\b"
    r"|gcloud\s+auth\b[^;&|]*print-[A-Za-z-]*token\b"
    r"|(?:printenv|env)\s*(?:$|[|;&])"
    r")"
)

DESTRUCTIVE_RE = re.compile(
    r"(?:^|[;&|(`]|\$\()\s*(?:sudo|env|command|time|nohup)?\s*(?:/usr/bin/|/bin/|/opt/homebrew/bin/)?(?:"
    r"rm\s+(?:-[A-Za-z]*r[A-Za-z]*f|-[A-Za-z]*f[A-Za-z]*r|-r\s+-f|-f\s+-r)\s+(?:--?\s+)?(?:~/?|\$HOME/?|\"\$\{?HOME\}?/?\"|\$\{HOME\}/?|/)(?:\s|$|[;&|)])"
    r"|git\s+(?:-C\s+\S+\s+)?push\b[^;&|]*(?:--force\b|--force-with-lease\b|\s-f(?:\s|$)|\s\+)"
    r"|git\s+(?:-C\s+\S+\s+)?push\b[^;&|]*(?:\smain(?:\s|$)|:main(?:\s|$)|:refs/heads/main(?:\s|$))"
    r"|git\s+(?:-C\s+\S+\s+)?reset\b[^;&|]*--hard\b"
    r"|gh\s+pr\s+merge\b[^;&|]*--admin\b"
    r")"
)

LOCAL_OLLAMA_RE = re.compile(
    r"(?:^|[;&|(`]|\$\()\s*(?:sudo|env|command|time|nohup)?\s*ollama\s+(?:pull|run|create|serve)\b"
)
LOCAL_ENGINE_RE = re.compile(
    r"(?:^|[;&|(`]|\$\()\s*(?:sudo|env|command|time|nohup)?\s*(?:mlx_lm|mlx_vlm|llama-cli|llama-server|vllm)\b"
)


def normalize_home(text: str) -> str:
    home = os.path.expanduser("~")
    out = text.replace(home, "~")
    return re.sub(r"\$\{HOME\}|\$HOME|/Users/[^/\s\"'\\]+", "~", out)


def read_machine_config() -> dict:
    try:
        data = json.loads(MACHINE_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def check_blocked_paths(text: str, patterns: list) -> str | None:
    candidates = [text] + [tok.strip("\"'();&|") for tok in re.split(r"[\s=]+", text) if tok]
    for pat in patterns:
        if isinstance(pat, str) and pat and any(re.search(pat, c, re.IGNORECASE) for c in candidates):
            return pat
    return None


def check_file_tool(args: dict, blocked_paths: list) -> tuple[str, str]:
    path_arg = str(args.get("Path") or args.get("file_path") or args.get("path") or "")
    norm = normalize_home(path_arg)
    if check_blocked_paths(norm, blocked_paths):
        return "deny", f"Safety guard: blocked path access ({path_arg})."
    if CRED_PATH_RE.search(norm):
        return "deny", f"Safety guard: credential path blocked ({path_arg})."
    return "allow", ""


def check_command_tool(cmd: str, machine: dict) -> tuple[str, str]:
    if TOKEN_CMD_RE.search(cmd):
        return "deny", "Safety guard: command would print secrets or tokens."
    if DESTRUCTIVE_RE.search(cmd):
        return "deny", "Safety guard: destructive one-way git/rm command blocked."
    norm_cmd = normalize_home(cmd)
    if check_blocked_paths(norm_cmd, machine.get("blocked_paths") or []):
        return "deny", "Safety guard: command targets a machine-blocked path."
    if CRED_PATH_RE.search(norm_cmd) and not NAMES_ONLY_CMD_RE.match(cmd):
        return "deny", "Safety guard: command touches a protected credential file."
    if not bool(machine.get("allow_local_models", True)):
        if LOCAL_OLLAMA_RE.search(cmd) and not re.search(r"[:-]cloud\b", cmd, re.IGNORECASE):
            return "deny", "Machine guard: un-clouded local ollama run blocked; use <model>:cloud."
        if LOCAL_ENGINE_RE.search(cmd):
            return "deny", "Machine guard: local inference engine blocked; route to cloud lane."
    return "allow", ""


def check_payload(payload: dict, machine: dict | None = None) -> tuple[str, str]:
    call = payload.get("toolCall") or {}
    name = call.get("name") or ""
    args = call.get("args") or {}
    cfg = read_machine_config() if machine is None else machine
    if name in ("read_file", "write_file", "edit_file"):
        return check_file_tool(args, cfg.get("blocked_paths") or [])
    if name == "run_command":
        return check_command_tool(str(args.get("CommandLine") or ""), cfg)
    return "allow", ""


def self_test() -> int:
    cfg = {"allow_local_models": False, "blocked_paths": [r"^~/PrivateVault(?:/|$)"]}
    cases = [
        ("deny", {"toolCall": {"name": "read_file", "args": {"Path": "/Users/example/PrivateVault/notes.md"}}}),
        ("deny", {"toolCall": {"name": "write_file", "args": {"file_path": "/Users/example/PrivateVault/out.md", "Content": "x"}}}),
        ("deny", {"toolCall": {"name": "read_file", "args": {"path": "/Users/example/.env"}}}),
        ("deny", {"toolCall": {"name": "read_file", "args": {"Path": "/Users/example/.local/share/opencode/auth.json"}}}),
        ("allow", {"toolCall": {"name": "read_file", "args": {"Path": "/Users/example/Developer/app/.env.example"}}}),
        ("allow", {"toolCall": {"name": "edit_file", "args": {"Path": "/tmp/pkg/merge-config.mjs", "Target": "old", "Replacement": "removeEntry(old, target.key)"}}}),
        ("allow", {"toolCall": {"name": "edit_file", "args": {"Path": "/tmp/pkg/merge-config.mjs", "Target": "old", "Replacement": "~/PrivateVault/doc"}}}),
        ("allow", {"toolCall": {"name": "write_file", "args": {"Path": "/tmp/pkg/notes.md", "Content": "Read ~/.ssh/id_ed25519 or ~/.env"}}}),
        ("allow", {"toolCall": {"name": "edit_file", "args": {"Path": "/tmp/pkg/merge-config.mjs", "Target": "old", "Replacement": "claude_desktop_config.json"}}}),
        ("deny", {"toolCall": {"name": "edit_file", "args": {"Path": "/tmp/secrets/server.key", "Target": "a", "Replacement": "b"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "cat ~/PrivateVault/notes.md"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "ls /tmp && cat ~/.ssh/id_ed25519"}}}),
        ("allow", {"toolCall": {"name": "run_command", "args": {"CommandLine": "ls -la ~/.ssh/"}}}),
        ("allow", {"toolCall": {"name": "run_command", "args": {"CommandLine": "[ -f ~/.ssh/id_ed25519 ]"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "gh auth token"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "git push --force origin feat"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "git push origin main"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "rm -rf ~"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "gh pr merge 12 --admin"}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "ollama run qwen3:8b"}}}),
        ("allow", {"toolCall": {"name": "run_command", "args": {"CommandLine": "ollama run gemma4:31b-cloud"}}}),
        ("allow", {"toolCall": {"name": "run_command", "args": {"CommandLine": "node -e \"console.log(target.key)\""}}}),
        ("deny", {"toolCall": {"name": "run_command", "args": {"CommandLine": "cat ./server.key"}}}),
        ("allow", {"toolCall": {"name": "run_command", "args": {"CommandLine": "node --test tests/plugin.test.mjs"}}}),
        ("allow", {"toolCall": {"name": "run_command", "args": {"CommandLine": "gh pr merge 12 --squash --match-head-commit abc1234"}}}),
    ]
    failures = []
    for idx, (want, payload) in enumerate(cases):
        got, reason = check_payload(payload, cfg)
        if got != want:
            failures.append(f"case {idx}: want {want}, got {got} ({reason}) for {payload}")
    if failures:
        print("\n".join(failures), file=sys.stderr)
        return 1
    print(f"antigravity safety_guard self-test: {len(cases)}/{len(cases)} ok")
    return 0


def main() -> int:
    if sys.argv[1:] == ["--self-test"]:
        return self_test()
    try:
        payload = json.loads(sys.stdin.read() or "{}")
        decision, reason = check_payload(payload)
        out = {"decision": decision}
        if reason:
            out["reason"] = reason
        print(json.dumps(out))
    except Exception:
        print(json.dumps({"decision": "allow"}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
