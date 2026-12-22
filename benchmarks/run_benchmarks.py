from __future__ import annotations

import argparse
import platform
import tempfile
import time
from pathlib import Path

import faiss
import numpy as np
import torch

from pochi.embedder import DEFAULT_MODEL_NAME, MultimodalEmbedder, l2_normalize
from pochi.scanner import scan_folder
from pochi.search import PochiEngine


def bench_device_throughput(image_paths: list[Path], device: str, target_count: int = 64) -> float:
    embedder = MultimodalEmbedder(model_name=DEFAULT_MODEL_NAME, device=device)
    # Warm up model weights & device kernels
    embedder.embed_images(image_paths[: min(4, len(image_paths))], batch_size=4)

    batch_paths = [image_paths[i % len(image_paths)] for i in range(target_count)]
    t0 = time.perf_counter()
    embedder.embed_images(batch_paths, batch_size=16)
    if device == "mps":
        torch.mps.synchronize()
    elapsed = time.perf_counter() - t0
    return target_count / elapsed


def bench_cache_speedup(folder: Path) -> tuple[int, float, float]:
    embedder = MultimodalEmbedder(model_name=DEFAULT_MODEL_NAME)
    # Warm up model once so cold time reflects indexing + embedding, not weight download
    scanned, _ = scan_folder(folder)
    if not scanned:
        raise SystemExit(f"No supported images found in {folder}")
    embedder.embed_images([scanned[0].file_path], batch_size=1)

    with tempfile.TemporaryDirectory() as tmp:
        engine = PochiEngine(cache_dir=Path(tmp) / ".pochi", embedder=embedder)
        cold = engine.index_folder(folder)
        warm = engine.index_folder(folder)
        return cold.total, cold.elapsed_ms, warm.elapsed_ms


def bench_faiss_latency(
    dim: int = 768,
    sizes: tuple[int, ...] = (500, 5_000, 20_000),
    n_queries: int = 200,
    k: int = 20,
) -> list[tuple[int, float, float]]:
    rng = np.random.default_rng(42)
    queries = l2_normalize(rng.standard_normal((n_queries, dim)).astype(np.float32))
    rows: list[tuple[int, float, float]] = []

    for n in sizes:
        vecs = l2_normalize(rng.standard_normal((n, dim)).astype(np.float32))
        index = faiss.IndexFlatIP(dim)
        index.add(vecs)

        latencies_ms: list[float] = []
        for i in range(n_queries):
            q = queries[i : i + 1]
            t0 = time.perf_counter()
            index.search(q, k)
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        p50 = float(np.percentile(latencies_ms, 50))
        p95 = float(np.percentile(latencies_ms, 95))
        rows.append((n, p50, p95))

    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Pochi performance benchmarks.")
    parser.add_argument("--folder", type=Path, default=Path("sample_images"))
    args = parser.parse_args()

    scanned, _ = scan_folder(args.folder)
    if not scanned:
        raise SystemExit(f"No images found in {args.folder}")
    image_paths = [s.file_path for s in scanned]

    print(f"Running Pochi benchmarks on {platform.platform()} ({platform.machine()})...\n")

    cpu_ips = bench_device_throughput(image_paths, device="cpu")
    mps_ips = (
        bench_device_throughput(image_paths, device="mps")
        if torch.backends.mps.is_available()
        else None
    )

    n_imgs, cold_ms, warm_ms = bench_cache_speedup(args.folder)
    cache_speedup = cold_ms / max(warm_ms, 0.01)

    faiss_rows = bench_faiss_latency()

    print("### Benchmark Results (ready for README.md)\n")
    print("| Metric | Result |")
    print("| --- | --- |")
    print(f"| SigLIP Embedding Throughput (CPU) | {cpu_ips:.1f} images/sec |")
    if mps_ips is not None:
        print(
            f"| SigLIP Embedding Throughput (Apple Silicon MPS) | "
            f"{mps_ips:.1f} images/sec ({mps_ips / cpu_ips:.2f}x vs CPU) |"
        )
    print(
        f"| SHA-256 Incremental Re-Index ({n_imgs} images) | "
        f"{warm_ms:.1f} ms warm vs {cold_ms:.1f} ms cold ({cache_speedup:.1f}x faster) |"
    )
    for n, p50, p95 in faiss_rows:
        print(f"| FAISS `IndexFlatIP` Search ({n:,} vectors, top-20) | p50: {p50:.2f} ms · p95: {p95:.2f} ms |")


if __name__ == "__main__":
    main()