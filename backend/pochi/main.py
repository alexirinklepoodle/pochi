from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from pochi.colors import hex_to_rgb
from pochi.schemas import (
    BlendSearchRequest,
    ImageSearchRequest,
    IndexRequest,
    IndexResponse,
    MapResponse,
    PinItem,
    SearchHit,
    SearchResponse,
    TextSearchRequest,
)
from pochi.search import PochiEngine
from pochi.store import ImageRecord


def _to_pin(rec: ImageRecord) -> PinItem:
    return PinItem(
        id=rec.id,
        file_path=rec.file_path,
        filename=Path(rec.file_path).name,
        width=rec.width,
        height=rec.height,
        colors=rec.colors,
        x=rec.x,
        y=rec.y,
        thumb_url=f"/api/thumbnails/{rec.id}",
        image_url=f"/api/images/{rec.id}",
    )


def create_app(engine: PochiEngine | None = None) -> FastAPI:
    app = FastAPI(title="Pochi API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    cache_dir = Path(os.getenv("POCHI_CACHE_DIR", "../.pochi"))
    pochi_engine = engine or PochiEngine(cache_dir=cache_dir)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/index", response_model=IndexResponse)
    def index_folder(req: IndexRequest) -> IndexResponse:
        try:
            stats = pochi_engine.index_folder(Path(req.folder_path))
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return IndexResponse(
            total=stats.total,
            newly_embedded=stats.newly_embedded,
            cached=stats.cached,
            skipped=stats.skipped,
            elapsed_ms=stats.elapsed_ms,
        )

    @app.get("/api/map", response_model=MapResponse)
    def get_map(limit: int | None = Query(default=None, ge=1)) -> MapResponse:
        records = pochi_engine.store.get_all_images()
        if limit is not None:
            records = records[:limit]
        pins = [_to_pin(r) for r in records]
        return MapResponse(total=len(pins), pins=pins)

    @app.post("/api/search/text", response_model=SearchResponse)
    def search_text(req: TextSearchRequest) -> SearchResponse:
        hits = pochi_engine.search_text(req.query, k=req.k)
        return SearchResponse(
            results=[SearchHit(pin=_to_pin(h.image), score=h.score) for h in hits]
        )

    @app.post("/api/search/image", response_model=SearchResponse)
    def search_image(req: ImageSearchRequest) -> SearchResponse:
        try:
            hits = pochi_engine.search_image(req.image_id, k=req.k)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return SearchResponse(
            results=[SearchHit(pin=_to_pin(h.image), score=h.score) for h in hits]
        )

    @app.post("/api/search/blend", response_model=SearchResponse)
    def search_blend(req: BlendSearchRequest) -> SearchResponse:
        try:
            hits = pochi_engine.blend_search(
                image_a_id=req.image_a_id,
                alpha=req.alpha,
                image_b_id=req.image_b_id,
                                text_b=req.text_b,
                k=req.k,
                extras=(
                    [{"image_id": item.image_id, "text": item.text} for item in req.extras]
                    if req.extras
                    else None
                ),
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return SearchResponse(
            results=[SearchHit(pin=_to_pin(h.image), score=h.score) for h in hits]
        )

    @app.get("/api/search/color", response_model=SearchResponse)
    def search_color(
        hex: str = Query(..., description="Hex color like #F5D0C5"),
        k: int = Query(default=20, ge=1, le=200),
    ) -> SearchResponse:
        try:
            hex_to_rgb(hex)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        hits = pochi_engine.filter_by_color(hex, k=k)
        return SearchResponse(
            results=[SearchHit(pin=_to_pin(h.image), score=h.score) for h in hits]
        )

    @app.get("/api/thumbnails/{image_id}")
    def get_thumbnail(image_id: int) -> FileResponse:
        rec = pochi_engine.store.get_image_by_id(image_id)
        if rec is None:
            raise HTTPException(status_code=404, detail="Image not found")
        thumb = pochi_engine.store.thumbnail_path(rec.sha256)
        if not thumb.exists():
            raise HTTPException(status_code=404, detail="Thumbnail not found")
        return FileResponse(thumb, media_type="image/webp")

    @app.get("/api/images/{image_id}")
    def get_image(image_id: int) -> FileResponse:
        rec = pochi_engine.store.get_image_by_id(image_id)
        if rec is None:
            raise HTTPException(status_code=404, detail="Image not found")
        path = Path(rec.file_path)
        if not path.exists():
            raise HTTPException(status_code=404, detail="Source image file not found")
        return FileResponse(path)

    return app


app = create_app()