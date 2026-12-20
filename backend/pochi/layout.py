from __future__ import annotations

import numpy as np
import umap
from sklearn.decomposition import PCA


def _normalize_coords(coords: np.ndarray, margin: float = 0.05) -> np.ndarray:
    """Scale 2D coordinates into [margin, 1 - margin] along both axes."""
    mins = coords.min(axis=0)
    maxs = coords.max(axis=0)
    spans = np.where(maxs - mins > 1e-8, maxs - mins, 1.0)
    scaled = (coords - mins) / spans
    return (margin + scaled * (1.0 - 2.0 * margin)).astype(np.float32)


def _spread_overlaps(
    coords: np.ndarray,
    min_dist: float = 0.045,
    iterations: int = 30,
) -> np.ndarray:
    """Gently push overlapping 2D points apart so thumbnails stay readable."""
    n = len(coords)
    if n <= 1:
        return coords

    pts = coords.astype(np.float64, copy=True)
    for _ in range(iterations):
        moved = False
        for i in range(n):
            diff = pts[i] - pts
            dist = np.linalg.norm(diff, axis=1)
            mask = (dist > 0) & (dist < min_dist)
            if not np.any(mask):
                continue
            moved = True
            push_dir = diff[mask] / dist[mask, None]
            push_mag = (min_dist - dist[mask]) * 0.35
            pts[i] += np.sum(push_dir * push_mag[:, None], axis=0)
        if not moved:
            break

    return _normalize_coords(pts)


def compute_layout(vectors: np.ndarray, min_dist: float = 0.045) -> np.ndarray:
    """
    Project high-dimensional image vectors into readable 2D (x, y) map coordinates
    in [0.05, 0.95]. Uses UMAP for 15+ images and falls back to PCA for tiny folders.
    """
    arr = np.asarray(vectors, dtype=np.float32)
    n = len(arr)
    if n == 0:
        return np.empty((0, 2), dtype=np.float32)
    if n == 1:
        return np.array([[0.5, 0.5]], dtype=np.float32)
    if n == 2:
        return np.array([[0.35, 0.5], [0.65, 0.5]], dtype=np.float32)

    if n < 15:
        n_components = min(2, arr.shape[1])
        coords = PCA(n_components=n_components, random_state=42).fit_transform(arr)
        if coords.shape[1] == 1:
            coords = np.hstack([coords, np.zeros((n, 1), dtype=np.float32)])
    else:
        reducer = umap.UMAP(
            n_components=2,
            n_neighbors=min(15, n - 1),
            min_dist=0.15,
            metric="cosine",
            random_state=42,
        )
        coords = reducer.fit_transform(arr)

    return _spread_overlaps(_normalize_coords(coords), min_dist=min_dist)