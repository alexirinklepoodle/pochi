from __future__ import annotations

from pathlib import Path
from typing import Any, Protocol

import numpy as np
import torch
from PIL import Image, ImageOps
from transformers import AutoModel, AutoProcessor

DEFAULT_MODEL_NAME = "google/siglip-base-patch16-224"


class Embedder(Protocol):
    """Interface shared by real models and fast test doubles."""

    @property
    def dim(self) -> int: ...

    def embed_images(self, image_paths: list[Path], batch_size: int = 16) -> np.ndarray: ...

    def embed_text(self, queries: list[str]) -> np.ndarray: ...


def select_device() -> str:
    if torch.backends.mps.is_available():
        return "mps"
    if torch.cuda.is_available():
        return "cuda"
    return "cpu"


def l2_normalize(vectors: np.ndarray) -> np.ndarray:
    arr = np.asarray(vectors, dtype=np.float32)
    if arr.ndim == 1:
        arr = arr.reshape(1, -1)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    return (arr / np.maximum(norms, 1e-12)).astype(np.float32)


def _extract_tensor(output: Any) -> torch.Tensor:
    if isinstance(output, torch.Tensor):
        return output
    if hasattr(output, "pooler_output") and output.pooler_output is not None:
        return output.pooler_output
    return output[0]


class MultimodalEmbedder:
    """Local SigLIP / CLIP embedder running on Apple Silicon MPS, CUDA, or CPU."""

    def __init__(
        self,
        model_name: str = DEFAULT_MODEL_NAME,
        device: str | None = None,
    ) -> None:
        self.model_name = model_name
        self.device = device or select_device()
        self._processor: Any = None
        self._model: Any = None
        self._dim: int | None = None

    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        self._processor = AutoProcessor.from_pretrained(self.model_name)
        self._model = AutoModel.from_pretrained(self.model_name).to(self.device)
        self._model.eval()

        config = self._model.config
        if hasattr(config, "projection_dim"):
            self._dim = int(config.projection_dim)
        elif hasattr(config, "vision_config") and hasattr(config.vision_config, "hidden_size"):
            self._dim = int(config.vision_config.hidden_size)
        else:
            sample = self.embed_text(["test"])
            self._dim = int(sample.shape[1])

    @property
    def dim(self) -> int:
        self._ensure_loaded()
        assert self._dim is not None
        return self._dim

    def embed_images(self, image_paths: list[Path], batch_size: int = 16) -> np.ndarray:
        self._ensure_loaded()
        if not image_paths:
            return np.empty((0, self.dim), dtype=np.float32)

        all_chunks: list[np.ndarray] = []
        with torch.no_grad():
            for start in range(0, len(image_paths), batch_size):
                batch_paths = image_paths[start : start + batch_size]
                pil_images: list[Image.Image] = []
                for p in batch_paths:
                    with Image.open(p) as img:
                        pil_images.append(ImageOps.exif_transpose(img).convert("RGB"))

                inputs = self._processor(images=pil_images, return_tensors="pt")
                inputs = {k: v.to(self.device) for k, v in inputs.items()}
                features = _extract_tensor(self._model.get_image_features(**inputs))
                all_chunks.append(features.detach().cpu().numpy())

        return l2_normalize(np.vstack(all_chunks))

    def embed_text(self, queries: list[str]) -> np.ndarray:
        self._ensure_loaded()
        if not queries:
            return np.empty((0, self.dim), dtype=np.float32)

        with torch.no_grad():
            inputs = self._processor(
                text=queries,
                padding="max_length",
                truncation=True,
                return_tensors="pt",
            )
            inputs = {k: v.to(self.device) for k, v in inputs.items()}
            features = _extract_tensor(self._model.get_text_features(**inputs))
            return l2_normalize(features.detach().cpu().numpy())