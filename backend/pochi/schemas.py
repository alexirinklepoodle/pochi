from __future__ import annotations

from pydantic import BaseModel, Field


class IndexRequest(BaseModel):
    folder_path: str = Field(min_length=1)


class IndexResponse(BaseModel):
    total: int
    newly_embedded: int
    cached: int
    skipped: int
    elapsed_ms: float


class PinItem(BaseModel):
    id: int
    file_path: str
    filename: str
    width: int
    height: int
    colors: list[str]
    x: float
    y: float
    thumb_url: str
    image_url: str


class MapResponse(BaseModel):
    total: int
    pins: list[PinItem]


class SearchHit(BaseModel):
    pin: PinItem
    score: float


class SearchResponse(BaseModel):
    results: list[SearchHit]


class TextSearchRequest(BaseModel):
    query: str = Field(min_length=1)
    k: int = Field(default=20, ge=1, le=200)


class ImageSearchRequest(BaseModel):
    image_id: int = Field(ge=1)
    k: int = Field(default=20, ge=1, le=200)


class BlendIngredient(BaseModel):
    image_id: int | None = Field(default=None, ge=1)
    text: str | None = None


class BlendSearchRequest(BaseModel):
    image_a_id: int = Field(ge=1)
    image_b_id: int | None = Field(default=None, ge=1)
    text_b: str | None = None
    alpha: float = Field(default=0.5, ge=0.0, le=1.0)
    k: int = Field(default=20, ge=1, le=200)
    extras: list[BlendIngredient] | None = None