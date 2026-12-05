"""Local development server.

Serves the static frontend and the exact same API contract used on Vercel.

    python dev_server.py
    # or
    uvicorn dev_server:app --reload --port 8000

Open http://localhost:8000 for the landing page and
http://localhost:8000/chat for the workspace.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from multimind.config import MODEL_ORDER
from multimind.routers import (
    create_byok_app,
    create_enhance_app,
    create_index_app,
    create_model_app,
)

FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"

app = FastAPI(
    title="MultiMind (local)",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)


class ExactMountAlias:
    """Rewrite '/api/<name>' to '/api/<name>/' for mounted sub-apps.

    Starlette mounts only match the exact prefix when the trailing slash is
    present. The browser client uses the slash-less form because Vercel serves
    it that way, so local development normalises the path before routing.
    """

    ALIASES = {f"/api/{key}": f"/api/{key}/" for key in MODEL_ORDER}
    ALIASES["/api/enhance"] = "/api/enhance/"
    ALIASES["/api/byok"] = "/api/byok/"

    def __init__(self, asgi_app):
        self.asgi_app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"] in self.ALIASES:
            scope = dict(scope)
            scope["path"] = self.ALIASES[scope["path"]]
            scope["raw_path"] = scope["path"].encode("utf-8")
        await self.asgi_app(scope, receive, send)


app.add_middleware(ExactMountAlias)


@app.get("/api", include_in_schema=False)
def api_root():
    return {"service": "multimind-api", "docs": "/api/docs"}


for model_key in MODEL_ORDER:
    app.mount(f"/api/{model_key}", create_model_app(model_key))

app.mount("/api/enhance", create_enhance_app())
app.mount("/api/byok", create_byok_app())
app.mount("/api", create_index_app())

app.mount("/css", StaticFiles(directory=FRONTEND_DIR / "css"), name="css")
app.mount("/js", StaticFiles(directory=FRONTEND_DIR / "js"), name="js")
app.mount("/assets", StaticFiles(directory=FRONTEND_DIR / "assets"), name="assets")


@app.get("/", include_in_schema=False)
def landing_page():
    index = FRONTEND_DIR / "index.html"
    if not index.exists():
        return JSONResponse({"detail": "Frontend build not found."}, status_code=500)
    return FileResponse(index)


@app.get("/chat", include_in_schema=False)
def chat_page():
    chat = FRONTEND_DIR / "chat.html"
    if not chat.exists():
        return JSONResponse({"detail": "Chat page not found."}, status_code=500)
    return FileResponse(chat)


@app.get("/keys", include_in_schema=False)
def keys_page():
    keys = FRONTEND_DIR / "keys.html"
    if not keys.exists():
        return JSONResponse({"detail": "Keys page not found."}, status_code=500)
    return FileResponse(keys)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("dev_server:app", host="127.0.0.1", port=8000, reload=True)
