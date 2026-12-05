"""Static frontend and deployment guardrails.

These tests assert properties of the shipped files rather than executing a
browser. They are cheap regression checks for the Phase 1-4 requirements.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def test_active_frontend_has_no_localhost_urls():
    pattern = re.compile(r"https?://(?:localhost|127\.0\.0\.1)(?::\d+)?")
    for name in ("js/new.js", "js/config.js", "js/markdown.js", "js/keys.js", "chat.html", "keys.html", "index.html"):
        content = read(FRONTEND / name)
        assert not pattern.search(content), f"{name} contains a hardcoded localhost URL"


def test_active_frontend_uses_same_origin_api_by_default():
    config = read(FRONTEND / "js" / "config.js")
    assert "apiBase" in config
    assert "'/api'" in config


def test_model_labels_match_real_model_ids():
    config = read(FRONTEND / "js" / "config.js")
    expected = [
        "gemini-2.0-flash",
        "deepseek/deepseek-chat:free",
        "openai/gpt-oss-20b:free",
        "meta-llama/llama-3.1-405b:free",
    ]
    for model_id in expected:
        assert model_id in config

    for stale in ("ChatGPT 4", "Claude 3", "Grok", "GPT-4"):
        assert stale not in config


def test_no_unsafe_inline_event_handlers():
    for name in ("chat.html", "keys.html", "index.html"):
        content = read(FRONTEND / name)
        assert not re.search(r"\son[a-z]+\s*=", content, re.IGNORECASE), name


def test_conversation_titles_are_rendered_with_textcontent():
    source = read(FRONTEND / "js" / "new.js")
    assert source.count("innerHTML") == 1, "expected a single innerHTML use (safe markdown output)"
    assert "MARKDOWN.renderMarkdown" in source


def test_serverless_functions_do_not_contain_credentials():
    pattern = re.compile(r"(sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,})")
    for directory in ("api", "backend", "multimind"):
        for path in (ROOT / directory).glob("*.py"):
            assert not pattern.search(read(path)), f"possible credential in {path}"


def test_env_files_are_not_tracked():
    import subprocess

    result = subprocess.run(
        ["git", "ls-files", ".env", "backend/.env"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    assert result.stdout.strip() == ""


def test_vercel_routing_matches_model_registry():
    config = json.loads(read(ROOT / "vercel.json"))
    routes = " ".join(
        item.get("src", "") + " " + item.get("dest", "") for item in config["routes"]
    )
    for key in ("gemini", "deepseek", "gptoss", "llama", "enhance", "index"):
        assert key in routes


def test_no_debug_or_secret_logging_in_shared_code():
    log_call = re.compile(r"logger\.(?:debug|info|warning|error)\((.{0,300}?)\)", re.DOTALL)
    for path in (ROOT / "multimind").glob("*.py"):
        source = read(path)
        assert "print(" not in source, path
        for match in log_call.finditer(source):
            assert "prompt" not in match.group(1).lower(), f"prompt logging in {path}"
            assert "api_key" not in match.group(1).lower(), f"key logging in {path}"
