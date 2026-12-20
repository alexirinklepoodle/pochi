from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from sklearn.cluster import KMeans


def rgb_to_hex(rgb: tuple[int, int, int]) -> str:
    r, g, b = rgb
    return f"#{r:02X}{g:02X}{b:02X}"


def hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) != 6:
        raise ValueError(f"Invalid hex color: {hex_color}")
    return (
        int(cleaned[0:2], 16),
        int(cleaned[2:4], 16),
        int(cleaned[4:6], 16),
    )


def color_distance(hex_a: str, hex_b: str) -> float:
    """Euclidean RGB distance between two hex colors (0 = identical)."""
    a = np.array(hex_to_rgb(hex_a), dtype=np.float32)
    b = np.array(hex_to_rgb(hex_b), dtype=np.float32)
    return float(np.linalg.norm(a - b))


def extract_palette(image_path: Path, num_colors: int = 5) -> list[str]:
    """
    Extract up to `num_colors` dominant hex swatches sorted from most to least common.
    """
    with Image.open(image_path) as img:
        small = ImageOps.exif_transpose(img).convert("RGB").resize((64, 64))
        pixels = np.asarray(small, dtype=np.float32).reshape(-1, 3)

    unique_colors, counts = np.unique(pixels.astype(np.int32), axis=0, return_counts=True)
    if len(unique_colors) <= num_colors:
        order = np.argsort(-counts)
        return [rgb_to_hex(tuple(int(c) for c in unique_colors[i])) for i in order]

    kmeans = KMeans(n_clusters=num_colors, n_init=10, random_state=42)
    labels = kmeans.fit_predict(pixels)
    _, label_counts = np.unique(labels, return_counts=True)
    order = np.argsort(-label_counts)

    swatches: list[str] = []
    for idx in order:
        center = np.clip(np.round(kmeans.cluster_centers_[idx]), 0, 255).astype(int)
        swatches.append(rgb_to_hex((int(center[0]), int(center[1]), int(center[2]))))
    return swatches