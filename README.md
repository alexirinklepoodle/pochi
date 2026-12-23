# Pochi

Pochi is a free, open-source, local-first visual vibe explorer. Point it at any image folder already on your computer and it lays the images out on a 2D map clustered by visual mood. You can search by text, find similar images, filter by dominant color, or blend an image with any mix of other images and vibe words using a slider. Everything runs offline, with no API keys and no uploads.

[![CI](https://github.com/alexirinklepoodle/pochi/actions/workflows/ci.yml/badge.svg)](https://github.com/alexirinklepoodle/pochi/actions/workflows/ci.yml)

## Features

![Pochi demo](docs/pochi-demo.gif)

- Indexes an existing local folder in place and caches results by SHA-256, so re-indexing skips unchanged images.
- Embeds images and text with [SigLIP](https://huggingface.co/google/siglip-base-patch16-224) and searches them with FAISS.
- Projects images onto a 2D vibe map with UMAP, falling back to PCA for small folders.
- Searches by text, by similar image, by dominant color, or by blending one image with any mix of other images and vibe words.
- Extracts the top 5 dominant colors from each image.

## Run with Docker

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000), click **Index Folder**, enter `/images`, and click **Index**. `/images` is the bundled `sample_images/` folder mounted read-only inside the container. To index a different folder on your Mac:

```bash
POCHI_IMAGES_DIR=/path/to/your/folder docker compose up --build
```

## Run locally

Backend (Python 3.11):

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
uvicorn pochi.main:app --reload
```

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The Vite dev server proxies `/api` to the backend on port 8000.

## Benchmarks

Measured on a MacBook Pro (Apple Silicon, arm64) with 13 sample images:

| Metric | Result |
| --- | --- |
| SigLIP embedding throughput (CPU) | 15.3 images/sec |
| SigLIP embedding throughput (Apple Silicon MPS) | 45.6 images/sec (2.99x vs CPU) |
| SHA-256 incremental re-index (13 images) | 87.5 ms warm vs 1177.2 ms cold (13.5x faster) |
| FAISS `IndexFlatIP` search (500 vectors, top-20) | p50: 0.03 ms · p95: 0.03 ms |
| FAISS `IndexFlatIP` search (5,000 vectors, top-20) | p50: 0.28 ms · p95: 0.29 ms |
| FAISS `IndexFlatIP` search (20,000 vectors, top-20) | p50: 1.12 ms · p95: 1.14 ms |

Reproduce them from the repo root:

```bash
OMP_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false backend/.venv/bin/python benchmarks/run_benchmarks.py --folder sample_images
```

## Tests

```bash
cd backend
.venv/bin/pytest -v
.venv/bin/ruff check pochi tests
```

GitHub Actions runs the backend lint and tests, plus the frontend type-check and production build, on every push and pull request.

## License

[MIT](LICENSE)
