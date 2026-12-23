import { FolderOpen, Loader2, Palette, Search, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  fetchMap,
  indexFolder,
  searchBlend,
  searchColor,
  searchImage,
  searchText,
  type PinItem,
  type SearchHit,
} from "./api";
import { InspectorDrawer } from "./components/InspectorDrawer";
import { VibeCanvas } from "./components/VibeCanvas";

export default function App() {
  const [pins, setPins] = useState<PinItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [folderOpen, setFolderOpen] = useState(false);
  const [folderPath, setFolderPath] = useState("../sample_images");

  const [query, setQuery] = useState("");
  const [colorHex, setColorHex] = useState("#f5b8c6");

  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [scoreMap, setScoreMap] = useState<Map<number, number> | null>(null);
  const [topHits, setTopHits] = useState<SearchHit[]>([]);

  const [selectedPin, setSelectedPin] = useState<PinItem | null>(null);
  const [blendPins, setBlendPins] = useState<PinItem[]>([]);
  const [pickingBlendB, setPickingBlendB] = useState(false);

  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const showNotice = (kind: "ok" | "err", text: string) => {
    setNotice({ kind, text });
  };

  const loadMap = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchMap();
      setPins(data.pins);
    } catch (err) {
      showNotice(
        "err",
        err instanceof Error ? err.message : "Could not reach backend on port 8000",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMap();
  }, [loadMap]);

  const applyHits = (label: string, hits: SearchHit[]) => {
    const topCount = Math.max(1, Math.min(8, Math.ceil(pins.length * 0.35)));
    const top = hits.slice(0, topCount);
    const next = new Map<number, number>();
    for (const h of top) {
      next.set(h.pin.id, h.score);
    }
    setTopHits(top);
    setScoreMap(next);
    setActiveLabel(`${label} · top ${top.length}`);
  };

  const clearSearch = () => {
    setTopHits([]);
    setScoreMap(null);
    setActiveLabel(null);
    setQuery("");
  };

  const handleIndex = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderPath.trim()) return;
    try {
      setBusy(true);
      const stats = await indexFolder(folderPath.trim());
      await loadMap();
      clearSearch();
      setFolderOpen(false);
      showNotice(
        "ok",
        `Indexed ${stats.total} images (${stats.newly_embedded} new, ${stats.cached} cached) in ${Math.round(stats.elapsed_ms)} ms`,
      );
    } catch (err) {
      showNotice("err", err instanceof Error ? err.message : "Indexing failed");
    } finally {
      setBusy(false);
    }
  };

  const handleTextSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      clearSearch();
      return;
    }
    try {
      setBusy(true);
      const res = await searchText(trimmed);
      applyHits(`"${trimmed}"`, res.results);
    } catch (err) {
      showNotice("err", err instanceof Error ? err.message : "Search failed");
    } finally {
      setBusy(false);
    }
  };

  const handleColorSearch = async (hex: string) => {
    setColorHex(hex);
    try {
      setBusy(true);
      const res = await searchColor(hex);
      applyHits(`Color ${hex.toUpperCase()}`, res.results);
    } catch (err) {
      showNotice("err", err instanceof Error ? err.message : "Color search failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSimilarSearch = async (pin: PinItem) => {
    try {
      setBusy(true);
      const res = await searchImage(pin.id);
      applyHits(`Similar to ${pin.filename}`, res.results);
    } catch (err) {
      showNotice("err", err instanceof Error ? err.message : "Similarity search failed");
    } finally {
      setBusy(false);
    }
  };

  const handleBlendSearch = async (params: {
    extras: { imageId?: number; text?: string; label: string }[];
    alpha: number;
  }) => {
    if (!selectedPin) return;
    try {
      setBusy(true);
      const res = await searchBlend({
        image_a_id: selectedPin.id,
        extras: params.extras.map((extra) =>
          extra.imageId !== undefined ? { image_id: extra.imageId } : { text: extra.text },
        ),
        alpha: params.alpha,
      });
      const label = `Blend: ${selectedPin.filename} + ${params.extras
        .map((extra) => extra.label)
        .join(" + ")}`;
      applyHits(label, res.results);
    } catch (err) {
      showNotice("err", err instanceof Error ? err.message : "Vibe blend failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectPin = (pin: PinItem) => {
    if (pickingBlendB && selectedPin && pin.id !== selectedPin.id) {
      setBlendPins((prev) => (prev.some((p) => p.id === pin.id) ? prev : [...prev, pin]));
      setPickingBlendB(false);
      return;
    }
    if (selectedPin && pin.id !== selectedPin.id) setBlendPins([]);
    setSelectedPin(pin);
    setPickingBlendB(false);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {/* Floating top toolbar */}
      <header className="fixed top-4 right-4 left-4 z-30 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-[#ead9cf] bg-white/95 px-4 py-2 shadow-sm backdrop-blur-md">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#ffe4eb] text-[#ff5c8a]">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="text-base font-extrabold tracking-tight text-[#3a2e2b]">pochi</span>
          <span className="rounded-full bg-[#fdf1eb] px-2.5 py-0.5 text-xs font-semibold text-[#8a756f]">
            {pins.length} pins
          </span>
          <button
            type="button"
            onClick={() => setFolderOpen((v) => !v)}
            className="ml-1 flex items-center gap-1.5 rounded-full bg-[#3a2e2b] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#52413d]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Index Folder
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#ead9cf] bg-white/95 p-1.5 shadow-sm backdrop-blur-md">
          <form onSubmit={handleTextSearch} className="flex items-center gap-1.5 pl-2.5">
            <Search className="h-4 w-4 text-[#9a847e]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Search by vibe... e.g. "cozy matcha"'
              className="w-56 bg-transparent text-sm text-[#3a2e2b] outline-none placeholder:text-[#b09d97] sm:w-72"
            />
            {query && (
              <button
                type="button"
                onClick={clearSearch}
                className="rounded-full p-1 text-[#9a847e] hover:bg-[#f9ece6]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-[#ff7e9d] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#f26588] disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Search"}
            </button>
          </form>

          <label
            title="Filter by color"
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#ead9cf] bg-[#fdf8f5] px-2.5 py-1.5 text-xs font-semibold text-[#6b5853] hover:border-[#ff7e9d]"
          >
            <Palette className="h-3.5 w-3.5" />
            <input
              type="color"
              value={colorHex}
              onChange={(e) => void handleColorSearch(e.target.value)}
              className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
            />
          </label>
        </div>
      </header>

      {/* Folder indexer popover */}
      {folderOpen && (
        <form
          onSubmit={handleIndex}
          className="fixed top-20 left-4 z-40 w-96 rounded-3xl border border-[#ead9cf] bg-white p-4 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-bold text-[#3a2e2b]">Index a local image folder</span>
            <button
              type="button"
              onClick={() => setFolderOpen(false)}
              className="rounded-full p-1 text-[#7d6963] hover:bg-[#f9ece6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mb-3 text-xs text-[#8a756f]">
            Paste any folder path on your Mac (or use <code>../sample_images</code>). Everything
            stays local and cached.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={folderPath}
              onChange={(e) => setFolderPath(e.target.value)}
              placeholder="~/Desktop/inspo"
              className="flex-1 rounded-xl border border-[#e6d5cc] px-3 py-2 text-sm outline-none focus:border-[#ff7e9d]"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#ff7e9d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#f26588] disabled:opacity-50"
            >
              {busy ? "Indexing..." : "Index"}
            </button>
          </div>
        </form>
      )}

      {/* Active search pill & notices */}
      <div className="pointer-events-none fixed top-20 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
        {activeLabel && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-[#3a2e2b] px-4 py-1.5 text-xs font-semibold text-white shadow-md">
            <span>{activeLabel}</span>
            <button
              type="button"
              onClick={clearSearch}
              className="rounded-full bg-white/15 p-0.5 hover:bg-white/25"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {notice && (
          <div
            className={`pointer-events-auto flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold shadow-md ${
              notice.kind === "ok"
                ? "bg-[#e7f7ef] text-[#1f6b47] border border-[#b9e6cf]"
                : "bg-[#ffecef] text-[#b42341] border border-[#f5c2cd]"
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded-full p-0.5 hover:bg-black/5"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Main 2D Vibe Map */}
      {loading ? (
        <div className="pochi-dot-grid flex h-full w-full items-center justify-center">
          <div className="flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#6b5853] shadow-sm">
            <Loader2 className="h-4 w-4 animate-spin text-[#ff7e9d]" />
            Loading your vibe map...
          </div>
        </div>
      ) : pins.length === 0 ? (
        <div className="pochi-dot-grid flex h-full w-full items-center justify-center p-6">
          <div className="max-w-sm rounded-3xl border border-[#ead9cf] bg-white p-6 text-center shadow-sm">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ffe4eb] text-[#ff5c8a]">
              <FolderOpen className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold text-[#3a2e2b]">Your vibe map is empty</h1>
            <p className="mt-1 text-sm text-[#8a756f]">
              Click <strong>Index Folder</strong> above to point Pochi at any folder of images on
              your Mac.
            </p>
            <button
              type="button"
              onClick={() => setFolderOpen(true)}
              className="mt-4 rounded-full bg-[#ff7e9d] px-5 py-2 text-sm font-semibold text-white hover:bg-[#f26588]"
            >
              Index a Folder
            </button>
          </div>
        </div>
      ) : (
        <VibeCanvas
          pins={pins}
          scoreMap={scoreMap}
          selectedPinId={selectedPin?.id ?? null}
          blendPinBIds={blendPins.map((p) => p.id)}
          pickingBlendB={pickingBlendB}
          onSelectPin={handleSelectPin}
        />
      )}

      {/* Ranked Top Matches bar */}
      {topHits.length > 0 && (
        <div className="fixed bottom-4 left-1/2 z-20 flex max-w-[calc(100vw-26rem)] -translate-x-1/2 items-center gap-2 overflow-x-auto rounded-2xl border border-[#ead9cf] bg-white/95 p-2 shadow-lg backdrop-blur-md">
          <span className="px-1.5 text-[11px] font-bold tracking-wide text-[#8a756f] uppercase">
            Top Matches
          </span>
          {topHits.map((hit, idx) => (
            <button
              key={hit.pin.id}
              type="button"
              onClick={() => handleSelectPin(hit.pin)}
              className="group relative flex shrink-0 items-center gap-2 rounded-xl border border-[#f2e5de] bg-[#fdf8f5] p-1 pr-2.5 transition hover:border-[#ff7e9d]"
            >
              <img
                src={hit.pin.thumb_url}
                alt={hit.pin.filename}
                className="h-10 w-10 rounded-lg object-cover"
              />
              <div className="text-left">
                <div className="text-[11px] font-bold text-[#3a2e2b]">#{idx + 1}</div>
                <div className="text-[11px] font-semibold text-[#ff5c8a]">
                  {Math.round(hit.score * 100)}%
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Right-side inspector drawer */}
      {selectedPin && (
        <InspectorDrawer
          key={selectedPin.id}
          pin={selectedPin}
          blendPins={blendPins}
          pickingBlendB={pickingBlendB}
          onClose={() => {
            setSelectedPin(null);
            setBlendPins([]);
            setPickingBlendB(false);
          }}
          onSearchSimilar={(p) => void handleSimilarSearch(p)}
          onSearchColor={(hex) => void handleColorSearch(hex)}
          onStartPickBlendB={() => setPickingBlendB(true)}
          onRemoveBlendPin={(id) => setBlendPins((prev) => prev.filter((p) => p.id !== id))}
          onResetBlend={() => {
            setBlendPins([]);
            setPickingBlendB(false);
            clearSearch();
          }}
          onRunBlend={(params) => void handleBlendSearch(params)}
        />
      )}
    </div>
  );
}