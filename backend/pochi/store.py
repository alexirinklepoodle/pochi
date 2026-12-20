from __future__ import annotations

import json
import sqlite3
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import faiss
import numpy as np

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS images (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  faiss_idx   INTEGER UNIQUE NOT NULL,
  file_path   TEXT UNIQUE NOT NULL,
  sha256      TEXT NOT NULL,
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  colors_json TEXT NOT NULL,
  x           REAL NOT NULL,
  y           REAL NOT NULL,
  indexed_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_images_sha256 ON images(sha256);
"""


@dataclass(frozen=True)
class ImageRecord:
    id: int
    faiss_idx: int
    file_path: str
    sha256: str
    width: int
    height: int
    colors: list[str]
    x: float
    y: float
    indexed_at: str


class PochiStore:
    """Persists SQLite metadata, FAISS vectors, and cached thumbnails under `.pochi/`."""

    def __init__(self, cache_dir: Path) -> None:
        self.cache_dir = cache_dir.expanduser().resolve()
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.cache_dir / "pochi.db"
        self.index_path = self.cache_dir / "index.faiss"
        self.thumbs_dir = self.cache_dir / "thumbs"
        self.thumbs_dir.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with closing(self._connect()) as conn:
            conn.executescript(SCHEMA_SQL)
            conn.commit()

    def thumbnail_path(self, sha256: str) -> Path:
        return self.thumbs_dir / f"{sha256}.webp"

    def _row_to_record(self, row: sqlite3.Row) -> ImageRecord:
        return ImageRecord(
            id=int(row["id"]),
            faiss_idx=int(row["faiss_idx"]),
            file_path=str(row["file_path"]),
            sha256=str(row["sha256"]),
            width=int(row["width"]),
            height=int(row["height"]),
            colors=json.loads(row["colors_json"]),
            x=float(row["x"]),
            y=float(row["y"]),
            indexed_at=str(row["indexed_at"]),
        )

    def get_all_images(self) -> list[ImageRecord]:
        with closing(self._connect()) as conn:
            rows = conn.execute("SELECT * FROM images ORDER BY faiss_idx ASC").fetchall()
        return [self._row_to_record(r) for r in rows]

    def get_image_by_id(self, image_id: int) -> ImageRecord | None:
        with closing(self._connect()) as conn:
            row = conn.execute("SELECT * FROM images WHERE id = ?", (image_id,)).fetchone()
        return self._row_to_record(row) if row else None

    def get_image_by_faiss_idx(self, faiss_idx: int) -> ImageRecord | None:
        with closing(self._connect()) as conn:
            row = conn.execute(
                "SELECT * FROM images WHERE faiss_idx = ?", (faiss_idx,)
            ).fetchone()
        return self._row_to_record(row) if row else None

    def load_index(self) -> faiss.IndexFlatIP | None:
        if not self.index_path.exists():
            return None
        return faiss.read_index(str(self.index_path))

    def load_cached_by_sha256(self) -> dict[str, tuple[ImageRecord, np.ndarray]]:
        """Return existing records + vectors keyed by SHA-256 for fast re-indexing."""
        index = self.load_index()
        if index is None:
            return {}
        cached: dict[str, tuple[ImageRecord, np.ndarray]] = {}
        for rec in self.get_all_images():
            if 0 <= rec.faiss_idx < index.ntotal:
                vec = index.reconstruct(rec.faiss_idx).astype(np.float32)
                cached[rec.sha256] = (rec, vec)
        return cached

    def save_collection(
        self,
        items: list[dict],
        vectors: np.ndarray,
    ) -> list[ImageRecord]:
        """Atomically replace SQLite rows and the FAISS index with the latest collection."""
        now = datetime.now(timezone.utc).isoformat()
        with closing(self._connect()) as conn:
            conn.execute("DELETE FROM images")
            for idx, item in enumerate(items):
                conn.execute(
                    """
                    INSERT INTO images (
                      faiss_idx, file_path, sha256, width, height,
                      colors_json, x, y, indexed_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        idx,
                        str(item["file_path"]),
                        str(item["sha256"]),
                        int(item["width"]),
                        int(item["height"]),
                        json.dumps(item["colors"]),
                        float(item["x"]),
                        float(item["y"]),
                        now,
                    ),
                )
            conn.commit()

        if len(items) > 0:
            vecs = np.ascontiguousarray(vectors, dtype=np.float32)
            index = faiss.IndexFlatIP(vecs.shape[1])
            index.add(vecs)
            faiss.write_index(index, str(self.index_path))
        elif self.index_path.exists():
            self.index_path.unlink()

        return self.get_all_images()