"""The web API and the search page."""

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import _index
from .data import CATEGORIES
from .engine import Engine

STATIC = Path(__file__).parent / "static"
Text = Annotated[str, Query(min_length=1, max_length=300, description="What to search for")]
Count = Annotated[int, Query(ge=1, le=50)]


def create_app(engine: Engine | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        folder = Path(os.environ.get("HOPSCOTCH_DATA", "data"))
        app.state.engine = engine or Engine.load(folder)
        yield

    app = FastAPI(title="Hopscotch", description="Semantic news search", lifespan=lifespan)

    @app.get("/api/search")
    def search(request: Request, q: Text, k: Count = 10,
               mode: Literal["hybrid", "semantic", "keyword"] = "hybrid",
               category: Literal["World", "Sports", "Business", "Sci/Tech"] | None = None):
        return request.app.state.engine.search(q, mode, category, k)

    @app.get("/api/similar/{article_id}")
    def similar(request: Request, article_id: int, k: Count = 5):
        try:
            return {"results": request.app.state.engine.similar(article_id, k)}
        except IndexError:
            raise HTTPException(404, "No such article")

    @app.get("/api/trace")
    def trace(request: Request, q: Text, k: Count = 10):
        return request.app.state.engine.trace(q, k)

    @app.get("/api/stats")
    def stats(request: Request):
        e = request.app.state.engine
        return {"articles": len(e.articles), "categories": CATEGORIES,
                "parameters": e.model.parameter_count, "dimensions": e.model.dim,
                "index_layers": e.index.max_level + 1, "index_mb": round(e.index.memory_bytes / 1e6),
                "simd": _index.simd()}

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/", include_in_schema=False)
    def page():
        return FileResponse(STATIC / "index.html")

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    return app


app = create_app()
