from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
THUMBNAIL_MAX_SIZE = (256, 256)


@dataclass(frozen=True)
class ScannedImage:
    file_path: Path
    sha256: str
    width: int
    height: int


def compute_sha256(file_path: Path, chunk_size: int = 65536) -> str:
    """Compute the SHA-256 content hash of a file."""
    hasher = hashlib.sha256()
    with file_path.open("rb") as f:
        while chunk := f.read(chunk_size):
            hasher.update(chunk)
    return hasher.hexdigest()


def is_hidden(path: Path, root: Path) -> bool:
    """Return True if any path component relative to root starts with a dot."""
    rel_parts = path.relative_to(root).parts
    return any(part.startswith(".") for part in rel_parts)


def scan_folder(folder: Path) -> tuple[list[ScannedImage], int]:
    """
    Recursively scan a folder for valid image files.

    Returns:
        (valid_images, skipped_count) where skipped_count tracks corrupted
        or unreadable files with image extensions.
    """
    root = folder.expanduser().resolve()
    if not root.is_dir():
        raise FileNotFoundError(f"Folder not found: {root}")

    valid_images: list[ScannedImage] = []
    skipped = 0

    for path in sorted(root.rglob("*")):
        if not path.is_file() or is_hidden(path, root):
            continue
        if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
            continue

        try:
            with Image.open(path) as img:
                img.verify()
            with Image.open(path) as img:
                img = ImageOps.exif_transpose(img)
                width, height = img.size
        except (UnidentifiedImageError, OSError, ValueError):
            skipped += 1
            continue

        valid_images.append(
            ScannedImage(
                file_path=path,
                sha256=compute_sha256(path),
                width=width,
                height=height,
            )
        )

    return valid_images, skipped


def create_thumbnail(image_path: Path, thumb_path: Path) -> Path:
    """Generate and save a 256px WebP thumbnail if it does not already exist."""
    if thumb_path.exists():
        return thumb_path

    thumb_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(image_path) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail(THUMBNAIL_MAX_SIZE, Image.Resampling.LANCZOS)
        img.save(thumb_path, format="WEBP", quality=82)
    return thumb_path