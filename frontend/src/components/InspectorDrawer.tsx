import { Blend, Sparkles, X } from "lucide-react";
import { useState } from "react";
import type { PinItem } from "../api";

interface InspectorDrawerProps {
  pin: PinItem;
  blendPinB: PinItem | null;
  pickingBlendB: boolean;
  onClose: () => void;
  onSearchSimilar: (pin: PinItem) => void;
  onSearchColor: (hex: string) => void;
  onStartPickBlendB: () => void;
  onClearBlendB: () => void;
  onResetBlend: () => void;
  onRunBlend: (params: { imageBId?: number; textB?: string; alpha: number }) => void;
}

export function InspectorDrawer({
  pin,
  blendPinB,
  pickingBlendB,
  onClose,
  onSearchSimilar,
  onSearchColor,
  onStartPickBlendB,
  onClearBlendB,
  onResetBlend,
  onRunBlend,
}: InspectorDrawerProps) {
  const [blendMode, setBlendMode] = useState<"image" | "text">("text");
  const [textB, setTextB] = useState("");
  const [alpha, setAlpha] = useState(0.5);

  const canBlend =
    blendMode === "image" ? blendPinB !== null : textB.trim().length > 0;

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
                setTextB("");
                setAlpha(0.5);
                onResetBlend();
              }}
              className="text-[11px] font-semibold text-[#8a756f] hover:text-[#ff5c8a]"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f3e6df] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setBlendMode("text");
                onClearBlendB();
              }}
              className={`rounded-lg py-1.5 transition ${
                blendMode === "text" ? "bg-white text-[#3a2e2b] shadow-xs" : "text-[#7d6963]"
              }`}
            >
              + Vibe Word
            </button>
            <button
              type="button"
              onClick={() => setBlendMode("image")}
              className={`rounded-lg py-1.5 transition ${
                blendMode === "image" ? "bg-white text-[#3a2e2b] shadow-xs" : "text-[#7d6963]"
              }`}
            >
              + 2nd Image
            </button>
          </div>

          {blendMode === "text" ? (
            <input
              type="text"
              value={textB}
              onChange={(e) => setTextB(e.target.value)}
              placeholder='e.g. "pastel cafe" or "cozy night"'
              className="w-full rounded-xl border border-[#e6d5cc] bg-white px-3 py-2 text-sm outline-none focus:border-[#ff7e9d]"
            />
          ) : blendPinB ? (
            <div className="flex items-center justify-between rounded-xl border border-[#bfe3f0] bg-white p-2">
              <div className="flex min-w-0 items-center gap-2">
                <img
                  src={blendPinB.thumb_url}
                  alt={blendPinB.filename}
                  className="h-10 w-10 rounded-lg object-cover"
                />
                <span className="truncate text-xs font-semibold text-[#3a2e2b]">
                  {blendPinB.filename}
                </span>
              </div>
              <button
                type="button"
                onClick={onClearBlendB}
                className="rounded-full p-1 text-[#7d6963] hover:bg-[#f9ece6]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onStartPickBlendB}
              className={`w-full rounded-xl border border-dashed px-3 py-2 text-xs font-semibold transition ${
                pickingBlendB
                  ? "border-[#ff7e9d] bg-[#fff0f4] text-[#d94d70]"
                  : "border-[#d8c3b8] bg-white text-[#6b5853] hover:border-[#ff7e9d]"
              }`}
            >
              {pickingBlendB ? "Click any image on the map..." : "Pick 2nd image on map"}
            </button>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#7d6963]">
              <span className="truncate text-[#d94d70]">
                A: {pin.filename} ({Math.round((1 - alpha) * 100)}%)
              </span>
              <span className="truncate text-[#358eb0]">
                {blendMode === "text"
                  ? `"${textB.trim() || "Vibe word"}"`
                  : `B: ${blendPinB ? blendPinB.filename : "2nd image"}`}{" "}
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
            onClick={() =>
              onRunBlend(
                blendMode === "image"
                  ? { imageBId: blendPinB?.id, alpha }
                  : { textB: textB.trim(), alpha },
              )
            }
            className="w-full rounded-xl bg-[#ff7e9d] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#f26588] disabled:cursor-not-allowed disabled:opacity-45"
          >
            Blend Vibes
          </button>
        </div>
      </div>
    </aside>
  );
}