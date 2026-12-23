from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from pochi.colors import color_distance, extract_palette
from pochi.embedder import Embedder, MultimodalEmbedder, l2_normalize
from pochi.layout import compute_layout
from pochi.scanner import create_thumbnail, scan_folder
from pochi.store import ImageRecord, PochiStore

MAX_RGB_DISTANCE = float(np.sqrt(255.0**2 * 3))


@dataclass(frozen=True)
class IndexStats:
    total: int
    newly_embedded: int
    cached: int
    skipped: int
    elapsed_ms: float


@dataclass(frozen=True)
class SearchResult:
    image: ImageRecord
    score: float


class PochiEngine:
    """Orchestrates folder indexing, 2D vibe layout, and all four search modes."""

    def __init__(
        self,
        cache_dir: Path,
        embedder: Embedder | None = None,
    ) -> None:
        self.store = PochiStore(cache_dir)
        self.embedder: Embedder = embedder or MultimodalEmbedder()

    def index_folder(self, folder: Path, batch_size: int = 16) -> IndexStats:
        start = time.perf_counter()
        scanned, skipped = scan_folder(folder)
        cached_map = self.store.load_cached_by_sha256()

        to_embed_indices: list[int] = []
        to_embed_paths: list[Path] = []
        vectors_by_pos: dict[int, np.ndarray] = {}
        palettes_by_pos: dict[int, list[str]] = {}
        cached_count = 0

        for pos, img in enumerate(scanned):
            create_thumbnail(img.file_path, self.store.thumbnail_path(img.sha256))
            if img.sha256 in cached_map:
                old_rec, old_vec = cached_map[img.sha256]
                vectors_by_pos[pos] = old_vec
                palettes_by_pos[pos] = old_rec.colors
                cached_count += 1
            else:
                to_embed_indices.append(pos)
                to_embed_paths.append(img.file_path)

        if to_embed_paths:
            new_vecs = self.embedder.embed_images(to_embed_paths, batch_size=batch_size)
            for pos, vec, path in zip(to_embed_indices, new_vecs, to_embed_paths, strict=True):
                vectors_by_pos[pos] = vec
                palettes_by_pos[pos] = extract_palette(path)

        if scanned:
            all_vectors = np.vstack([vectors_by_pos[i] for i in range(len(scanned))]).astype(
                np.float32
            )
            coords = compute_layout(all_vectors)
        else:
            all_vectors = np.empty((0, 0), dtype=np.float32)
            coords = np.empty((0, 2), dtype=np.float32)

        items = [
            {
                "file_path": str(img.file_path),
                "sha256": img.sha256,
                "width": img.width,
                "height": img.height,
                "colors": palettes_by_pos[i],
                "x": float(coords[i, 0]),
                "y": float(coords[i, 1]),
            }
            for i, img in enumerate(scanned)
        ]
        self.store.save_collection(items, all_vectors)

        elapsed_ms = (time.perf_counter() - start) * 1000.0
        return IndexStats(
            total=len(scanned),
            newly_embedded=len(to_embed_paths),
            cached=cached_count,
            skipped=skipped,
            elapsed_ms=round(elapsed_ms, 2),
        )

    def _query_vector(
        self,
        vector: np.ndarray,
        k: int = 20,
        exclude_ids: set[int] | None = None,
    ) -> list[SearchResult]:
        index = self.store.load_index()
        if index is None or index.ntotal == 0:
            return []

        exclude = exclude_ids or set()
        fetch_k = min(index.ntotal, k + len(exclude))
        query = l2_normalize(vector)
        scores, indices = index.search(query, fetch_k)

        results: list[SearchResult] = []
        for score, faiss_idx in zip(scores[0], indices[0], strict=True):
            if faiss_idx < 0:
                continue
            rec = self.store.get_image_by_faiss_idx(int(faiss_idx))
            if rec is None or rec.id in exclude:
                continue
            results.append(SearchResult(image=rec, score=float(score)))
            if len(results) >= k:
                break
        return results

    def search_text(self, query: str, k: int = 20) -> list[SearchResult]:
        if not query.strip():
            return []
        vec = self.embedder.embed_text([query.strip()])[0]
        return self._query_vector(vec, k=k)

    def search_image(self, image_id: int, k: int = 20) -> list[SearchResult]:
        rec = self.store.get_image_by_id(image_id)
        if rec is None:
            raise KeyError(f"Image not found: {image_id}")
        index = self.store.load_index()
        if index is None:
            return []
        vec = index.reconstruct(rec.faiss_idx).astype(np.float32)
        return self._query_vector(vec, k=k, exclude_ids={image_id})

    def blend_search(
        self,
        image_a_id: int,
        alpha: float = 0.5,
        image_b_id: int | None = None,
        text_b: str | None = None,
        k: int = 20,
        extras: list[dict[str, int | str | None]] | None = None,
    ) -> list[SearchResult]:
        """Blend image A with one or more images and/or vibe words.

        With no `extras`, keep the original two-input blend: exactly one of
        `image_b_id` or `text_b`, mixed with A by `alpha`.
        With `extras`, each item is one image or one vibe word. The extras are
        averaged equally, and `alpha` mixes that average with A.
        """
        if not 0.0 <= alpha <= 1.0:
            raise ValueError("alpha must be between 0.0 and 1.0")

        rec_a = self.store.get_image_by_id(image_a_id)
        if rec_a is None:
            raise KeyError(f"Image not found: {image_a_id}")

        index = self.store.load_index()
        if index is None:
            return []

        vec_a = index.reconstruct(rec_a.faiss_idx).astype(np.float32)

        if extras:
            if image_b_id is not None or (text_b and text_b.strip()):
                raise ValueError("Provide extras, or image_b_id / text_b, not both")
            extra_vecs: list[np.ndarray] = []
            for item in extras:
                image_id = item.get("image_id")
                text = item.get("text")
                has_image = image_id is not None
                has_text = isinstance(text, str) and bool(text.strip())
                if has_image == has_text:
                    raise ValueError("Each extra must be exactly one image or one vibe word")
                if has_image:
                    rec = self.store.get_image_by_id(int(image_id))
                    if rec is None:
                        raise KeyError(f"Image not found: {image_id}")
                    extra_vecs.append(index.reconstruct(rec.faiss_idx).astype(np.float32))
                else:
                    assert isinstance(text, str)
                    extra_vecs.append(self.embedder.embed_text([text.strip()])[0])
            vec_b = np.mean(np.vstack(extra_vecs), axis=0).astype(np.float32)
        else:
            if (image_b_id is None) == (not text_b or not text_b.strip()):
                raise ValueError("Provide exactly one of image_b_id or text_b")
            if image_b_id is not None:
                rec_b = self.store.get_image_by_id(image_b_id)
                if rec_b is None:
                    raise KeyError(f"Image not found: {image_b_id}")
                vec_b = index.reconstruct(rec_b.faiss_idx).astype(np.float32)
            else:
                assert text_b is not None
                vec_b = self.embedder.embed_text([text_b.strip()])[0]

        blended = l2_normalize((1.0 - alpha) * vec_a + alpha * vec_b)[0]
        return self._query_vector(blended, k=k)

    def filter_by_color(self, hex_color: str, k: int = 20) -> list[SearchResult]:
        scored: list[SearchResult] = []
        for rec in self.store.get_all_images():
            if not rec.colors:
                continue
            best_dist = min(color_distance(hex_color, swatch) for swatch in rec.colors)
            similarity = max(0.0, 1.0 - best_dist / MAX_RGB_DISTANCE)
            scored.append(SearchResult(image=rec, score=similarity))
        scored.sort(key=lambda r: r.score, reverse=True)
        return scored[:k]