import { Blend, Plus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import type { PinItem } from "../api";

interface InspectorDrawerProps {
  pin: PinItem;
  blendPins: PinItem[];
  pickingBlendB: boolean;
  onClose: () => void;
  onSearchSimilar: (pin: PinItem) => void;
  onSearchColor: (hex: string) => void;
  onStartPickBlendB: () => void;
  onRemoveBlendPin: (id: number) => void;
  onResetBlend: () => void;
  onRunBlend: (params: {
    extras: { imageId?: number; text?: string; label: string }[];
    alpha: number;
  }) => void;
}

export function InspectorDrawer({
  pin,
  blendPins,
  pickingBlendB,
  onClose,
  onSearchSimilar,
  onSearchColor,
  onStartPickBlendB,
  onRemoveBlendPin,
  onResetBlend,
  onRunBlend,
}: InspectorDrawerProps) {
  const [blendWords, setBlendWords] = useState<string[]>([]);
  const [wordDraft, setWordDraft] = useState("");
  const [alpha, setAlpha] = useState(0.5);

  const draft = wordDraft.trim();
  const words =
    draft && !blendWords.some((w) => w.toLowerCase() === draft.toLowerCase())
      ? [...blendWords, draft]
      : blendWords;

  const addWord = () => {
    if (!draft) return;
    setBlendWords(words);
    setWordDraft("");
  };

  const extras = [
    ...blendPins.map((p) => ({ imageId: p.id, label: p.filename })),
    ...words.map((w) => ({ text: w, label: `"${w}"` })),
  ];
  const canBlend = extras.length > 0;

  return (
    <aside className="fixed top-20 right-4 bottom-4 z-30 flex w-84 flex-col overflow-hidden rounded-3xl border border-[#ead9cf] bg-white/95 shadow-xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-[#f2e5de] px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-[#3a2e2b]">{pin.filename}</h2>
          <p className="text-xs text-[#8a756f]">
            {pin.width} × {pin.height}px
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-[#7d6963] hover:bg-[#f9ece6]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div className="overflow-hidden rounded-2xl border border-[#f2e5de] bg-[#fdf8f5]">
          <img
            src={pin.image_url}
            alt={pin.filename}
            className="max-h-60 w-full object-contain"
          />
        </div>

        {/* Dominant colors */}
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-[#8a756f] uppercase">
            Palette · click a swatch to filter
          </p>
          <div className="flex gap-2">
            {pin.colors.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onSearchColor(hex)}
                title={`Filter by ${hex}`}
                className="group flex flex-1 flex-col items-center gap-1 rounded-xl border border-[#f2e5de] p-1.5 transition hover:border-[#ff7e9d]"
              >
                <span
                  style={{ backgroundColor: hex }}
                  className="h-6 w-full rounded-lg border border-black/10"
                />
                <span className="text-[10px] font-medium text-[#7d6963] group-hover:text-[#3a2e2b]">
                  {hex}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Similar search */}
        <button
          type="button"
          onClick={() => onSearchSimilar(pin)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#3a2e2b] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#52413d]"
        >
          <Sparkles className="h-4 w-4" />
          Find Similar Vibes
        </button>

        {/* Vibe Blender */}
        <div className="space-y-3 rounded-2xl border border-[#f2e5de] bg-[#fdf8f5] p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#3a2e2b]">
              <Blend className="h-4 w-4 text-[#ff7e9d]" />
              Vibe Blender
            </div>
            <button
              type="button"
              onClick={() => {
                setBlendWords([]);
                setWordDraft("");
                setAlpha(0.5);
                onResetBlend();
              }}
              className="text-[11px] font-semibold text-[#8a756f] hover:text-[#ff5c8a]"
            >
              Reset
            </button>
          </div>

          <p className="text-[11px] text-[#8a756f]">
            Add any mix of images and vibe words to blend with this image.
          </p>

          {(blendPins.length > 0 || blendWords.length > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {blendPins.map((p) => (
                <span
                  key={`img-${p.id}`}
                  className="flex items-center gap-1.5 rounded-full border border-[#bfe3f0] bg-white py-0.5 pr-1.5 pl-0.5 text-[11px] font-semibold text-[#3a2e2b]"
                >
                  <img src={p.thumb_url} alt={p.filename} className="h-6 w-6 rounded-full object-cover" />
                  <span className="max-w-[110px] truncate">{p.filename}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveBlendPin(p.id)}
                    className="rounded-full p-0.5 text-[#7d6963] hover:bg-[#f9ece6]"
                    title={`Remove ${p.filename}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {blendWords.map((w) => (
                <span
                  key={`word-${w}`}
                  className="flex items-center gap-1 rounded-full border border-[#f6c6d4] bg-white py-1 pr-1.5 pl-2.5 text-[11px] font-semibold text-[#3a2e2b]"
                >
                  "{w}"
                  <button
                    type="button"
                    onClick={() => setBlendWords((prev) => prev.filter((x) => x !== w))}
                    className="rounded-full p-0.5 text-[#7d6963] hover:bg-[#f9ece6]"
                    title={`Remove "${w}"`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex gap-1.5">
            <input
              type="text"
              value={wordDraft}
              onChange={(e) => setWordDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addWord();
                }
              }}
              placeholder='Add a vibe word, e.g. "cozy night"'
              className="min-w-0 flex-1 rounded-xl border border-[#e6d5cc] bg-white px-3 py-2 text-sm outline-none focus:border-[#ff7e9d]"
            />
            <button
              type="button"
              onClick={addWord}
              disabled={!draft}
              className="flex items-center gap-1 rounded-xl bg-[#3a2e2b] px-3 text-xs font-semibold text-white transition hover:bg-[#52413d] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>

          <button
            type="button"
            onClick={onStartPickBlendB}
            className={`w-full rounded-xl border border-dashed px-3 py-2 text-xs font-semibold transition ${
              pickingBlendB
                ? "border-[#ff7e9d] bg-[#fff0f4] text-[#d94d70]"
                : "border-[#d8c3b8] bg-white text-[#6b5853] hover:border-[#ff7e9d]"
            }`}
          >
            {pickingBlendB ? "Click any image on the map..." : "+ Add image from map"}
          </button>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#7d6963]">
              <span className="truncate text-[#d94d70]">
                A: {pin.filename} ({Math.round((1 - alpha) * 100)}%)
              </span>
              <span className="truncate text-[#358eb0]">
                {extras.length === 0
                  ? "Added vibes"
                  : extras.length === 1
                    ? extras[0].label
                    : `${extras.length} added vibes`}{" "}
                ({Math.round(alpha * 100)}%)
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={alpha}
              onChange={(e) => setAlpha(Number(e.target.value))}
              className="w-full accent-[#ff7e9d]"
            />
          </div>

          <button
            type="button"
            disabled={!canBlend}
            onClick={() => onRunBlend({ extras, alpha })}
            className="w-full rounded-xl bg-[#ff7e9d] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#f26588] disabled:cursor-not-allowed disabled:opacity-45"
          >
            Blend Vibes
          </button>
        </div>
      </div>
    </aside>
  );
}