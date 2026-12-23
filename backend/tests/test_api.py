from __future__ import annotations

from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from pochi.embedder import l2_normalize
from pochi.main import create_app
from pochi.search import PochiEngine


class FakeEmbedder:
    @property
    def dim(self) -> int:
        return 3

    def embed_images(self, image_paths: list[Path], batch_size: int = 16) -> np.ndarray:
        vecs = []
        for p in image_paths:
            with Image.open(p) as img:
                rgb = np.asarray(img.convert("RGB"), dtype=np.float32).mean(axis=(0, 1))
                vecs.append(rgb / 255.0 + 1e-4)
        return l2_normalize(np.vstack(vecs))

    def embed_text(self, queries: list[str]) -> np.ndarray:
        lookup = {
            "red": [1.0, 0.01, 0.01],
            "blue": [0.01, 0.01, 1.0],
            "green": [0.01, 1.0, 0.01],
        }
        return l2_normalize(np.array([lookup.get(q.lower(), [0.5, 0.5, 0.5]) for q in queries]))


def _make_img(path: Path, rgb: tuple[int, int, int]) -> None:
    Image.new("RGB", (64, 64), color=rgb).save(path)


def test_full_api_flow(tmp_path: Path) -> None:
    img_dir = tmp_path / "board"
    img_dir.mkdir()
    _make_img(img_dir / "red.png", (240, 20, 20))
    _make_img(img_dir / "blue.png", (20, 20, 240))
    _make_img(img_dir / "purple.png", (180, 20, 180))

    engine = PochiEngine(cache_dir=tmp_path / ".pochi", embedder=FakeEmbedder())
    client = TestClient(create_app(engine=engine))

    assert client.get("/api/health").json() == {"status": "ok"}

    # Missing folder returns 404
    assert client.post("/api/index", json={"folder_path": str(tmp_path / "nope")}).status_code == 404

    # Index valid folder
    idx_res = client.post("/api/index", json={"folder_path": str(img_dir)})
    assert idx_res.status_code == 200
    assert idx_res.json()["total"] == 3
    assert idx_res.json()["newly_embedded"] == 3

    # Map endpoint returns all pins with coordinates and thumbnail URLs
    map_res = client.get("/api/map")
    assert map_res.status_code == 200
    pins = map_res.json()["pins"]
    assert len(pins) == 3
    by_name = {p["filename"]: p["id"] for p in pins}

    # Text search
    text_res = client.post("/api/search/text", json={"query": "red", "k": 2})
    assert text_res.status_code == 200
    assert text_res.json()["results"][0]["pin"]["filename"] == "red.png"

    # Similar image search excludes itself
    sim_res = client.post("/api/search/image", json={"image_id": by_name["red.png"], "k": 2})
    assert sim_res.status_code == 200
    assert all(r["pin"]["id"] != by_name["red.png"] for r in sim_res.json()["results"])

    # Vibe blending: red + blue -> purple
    blend_res = client.post(
        "/api/search/blend",
        json={"image_a_id": by_name["red.png"], "image_b_id": by_name["blue.png"], "alpha": 0.5},
    )
    assert blend_res.status_code == 200
    assert blend_res.json()["results"][0]["pin"]["filename"] == "purple.png"

    # Invalid blend request returns 400
    bad_blend = client.post("/api/search/blend", json={"image_a_id": by_name["red.png"]})
    assert bad_blend.status_code == 400

    # Multi-input blend: a second image plus a vibe word together
    multi = client.post(
        "/api/search/blend",
        json={
            "image_a_id": by_name["red.png"],
            "extras": [{"image_id": by_name["blue.png"]}, {"text": "blue"}],
            "alpha": 0.5,
        },
    )
    assert multi.status_code == 200
    assert multi.json()["results"][0]["pin"]["filename"] == "purple.png"

    # An extra that is both an image and a word is invalid
    bad_extra = client.post(
        "/api/search/blend",
        json={
            "image_a_id": by_name["red.png"],
            "extras": [{"image_id": by_name["blue.png"], "text": "blue"}],
        },
    )
    assert bad_extra.status_code == 400

    # Color search + invalid hex
    color_res = client.get("/api/search/color", params={"hex": "#1414F0", "k": 2})
    assert color_res.status_code == 200
    assert color_res.json()["results"][0]["pin"]["filename"] == "blue.png"
    assert client.get("/api/search/color", params={"hex": "not-a-color"}).status_code == 400

    # Thumbnail endpoint returns WebP bytes
    thumb_res = client.get(f"/api/thumbnails/{by_name['red.png']}")
    assert thumb_res.status_code == 200
    assert thumb_res.headers["content-type"] == "image/webp"
    assert client.get("/api/thumbnails/99999").status_code == 404