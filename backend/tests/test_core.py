from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

from pochi.colors import extract_palette
from pochi.embedder import l2_normalize
from pochi.scanner import scan_folder
from pochi.search import PochiEngine


class FakeColorEmbedder:
    """Fast deterministic embedder mapping each image/query to its RGB color vector."""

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
            "green": [0.01, 1.0, 0.01],
            "blue": [0.01, 0.01, 1.0],
            "purple": [0.7, 0.01, 0.7],
        }
        vecs = [lookup.get(q.lower(), [0.5, 0.5, 0.5]) for q in queries]
        return l2_normalize(np.array(vecs, dtype=np.float32))


def _make_image(path: Path, rgb: tuple[int, int, int]) -> Path:
    Image.new("RGB", (80, 80), color=rgb).save(path)
    return path


def test_scanner_skips_hidden_and_corrupted_files(tmp_path: Path) -> None:
    _make_image(tmp_path / "good.png", (255, 100, 100))
    (tmp_path / "broken.jpg").write_bytes(b"not an image")
    hidden_dir = tmp_path / ".hidden"
    hidden_dir.mkdir()
    _make_image(hidden_dir / "secret.png", (0, 255, 0))

    images, skipped = scan_folder(tmp_path)
    assert len(images) == 1
    assert images[0].file_path.name == "good.png"
    assert skipped == 1


def test_extract_palette_solid_color(tmp_path: Path) -> None:
    img_path = _make_image(tmp_path / "matcha.png", (168, 213, 186))
    palette = extract_palette(img_path)
    assert palette == ["#A8D5BA"]


def test_index_caching_and_all_search_modes(tmp_path: Path) -> None:
    img_dir = tmp_path / "pics"
    img_dir.mkdir()
    _make_image(img_dir / "red.png", (240, 20, 20))
    _make_image(img_dir / "blue.png", (20, 20, 240))
    _make_image(img_dir / "purple.png", (180, 20, 180))
    _make_image(img_dir / "green.png", (20, 220, 20))

    engine = PochiEngine(cache_dir=tmp_path / ".pochi", embedder=FakeColorEmbedder())

    # Cold run embeds all 4 images
    stats_cold = engine.index_folder(img_dir)
    assert stats_cold.total == 4
    assert stats_cold.newly_embedded == 4
    assert stats_cold.cached == 0

    # Warm run hits SHA-256 cache for all 4 images
    stats_warm = engine.index_folder(img_dir)
    assert stats_warm.total == 4
    assert stats_warm.newly_embedded == 0
    assert stats_warm.cached == 4

    # Text search
    text_hits = engine.search_text("red", k=2)
    assert Path(text_hits[0].image.file_path).name == "red.png"

    # Color search
    color_hits = engine.filter_by_color("#14DC14", k=2)
    assert Path(color_hits[0].image.file_path).name == "green.png"

    # Vibe blending: red + blue at alpha=0.5 should surface purple first
    all_imgs = {Path(r.file_path).name: r.id for r in engine.store.get_all_images()}
    blend_hits = engine.blend_search(
        image_a_id=all_imgs["red.png"],
        image_b_id=all_imgs["blue.png"],
        alpha=0.5,
        k=3,
    )
    assert Path(blend_hits[0].image.file_path).name == "purple.png"

    # Image similarity excludes itself
    sim_hits = engine.search_image(all_imgs["red.png"], k=3)
    assert all(r.image.id != all_imgs["red.png"] for r in sim_hits)