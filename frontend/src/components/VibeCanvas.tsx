import { Maximize2, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PinItem } from "../api";

interface VibeCanvasProps {
  pins: PinItem[];
  scoreMap: Map<number, number> | null;
  selectedPinId: number | null;
  blendPinBIds: number[];
  pickingBlendB: boolean;
  onSelectPin: (pin: PinItem) => void;
}

const WORLD_W = 1400;
const WORLD_H = 950;
const PAD = 140;

export function VibeCanvas({
  pins,
  scoreMap,
  selectedPinId,
  blendPinBIds,
  pickingBlendB,
  onSelectPin,
}: VibeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 0.85 });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const positions = useMemo(() => {
    if (pins.length === 0) return new Map<number, { px: number; py: number }>();
    const xs = pins.map((p) => p.x);
    const ys = pins.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;

        const pts = pins.map((pin) => {
      const nx = pins.length === 1 ? 0.5 : (pin.x - minX) / spanX;
      const ny = pins.length === 1 ? 0.5 : (pin.y - minY) / spanY;
      return {
        id: pin.id,
        px: PAD + nx * (WORLD_W - PAD * 2),
        py: PAD + ny * (WORLD_H - PAD * 2),
      };
    });

    const minDist = 165;
    for (let iter = 0; iter < 25; iter++) {
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[j].px - pts[i].px;
          const dy = pts[j].py - pts[i].py;
          const dist = Math.hypot(dx, dy) || 0.01;
          if (dist < minDist) {
            const push = (minDist - dist) * 0.5;
            const ux = dx / dist;
            const uy = dy / dist;
            pts[i].px -= ux * push;
            pts[i].py -= uy * push;
            pts[j].px += ux * push;
            pts[j].py += uy * push;
          }
        }
      }
    }

    const map = new Map<number, { px: number; py: number }>();
    for (const p of pts) map.set(p.id, { px: p.px, py: p.py });
    return map;
  }, [pins]);

  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const scale = Math.min((rect.width - 80) / WORLD_W, (rect.height - 140) / WORLD_H, 1.05);
    const clamped = Math.max(0.35, scale);
    setTransform({
      scale: clamped,
      x: (rect.width - WORLD_W * clamped) / 2,
      y: (rect.height - WORLD_H * clamped) / 2 + 24,
    });
  }, []);

  useEffect(() => {
    fitView();
  }, [fitView, pins.length]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;

    setTransform((prev) => {
      const nextScale = Math.min(3.2, Math.max(0.25, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cursorX - (cursorX - prev.x) * ratio,
        y: cursorY - (cursorY - prev.y) * ratio,
      };
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: transform.x,
      origY: transform.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    setTransform((prev) => ({
      ...prev,
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    }));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const zoomBy = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((prev) => {
      const nextScale = Math.min(3.2, Math.max(0.25, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="pochi-dot-grid relative h-full w-full cursor-grab select-none overflow-hidden active:cursor-grabbing"
    >
      {pickingBlendB && (
        <div className="pointer-events-none absolute top-24 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#ff7e9d] px-4 py-1.5 text-sm font-semibold text-white shadow-md">
          Click an image on the map to add it to the blend
        </div>
      )}

      <div
        style={{
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          transformOrigin: "0 0",
          width: WORLD_W,
          height: WORLD_H,
        }}
        className="relative"
      >
        {pins.map((pin) => {
          const pos = positions.get(pin.id);
          if (!pos) return null;
          const score = scoreMap?.get(pin.id);
          const isMatch = scoreMap === null || score !== undefined;
          const isSelected = pin.id === selectedPinId;
          const blendIndex = blendPinBIds.indexOf(pin.id);
          const isBlendB = blendIndex !== -1;

          return (
            <button
              key={pin.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (dragRef.current.moved) return;
                onSelectPin(pin);
              }}
              style={{
                left: pos.px,
                top: pos.py,
                transform: "translate(-50%, -50%)",
              }}
              className={`group absolute rounded-2xl bg-white p-1.5 shadow-md transition-all duration-200 hover:z-30 hover:scale-110 hover:shadow-xl ${
                isSelected
                  ? "z-20 ring-4 ring-[#ff7e9d] shadow-xl"
                  : isBlendB
                    ? "z-20 ring-4 ring-[#7ec8e3] shadow-xl"
                    : "ring-1 ring-[#ead9cf]"
              } ${isMatch ? "opacity-100" : "opacity-20 grayscale-[40%]"}`}
            >
              <div className="relative h-28 w-28 overflow-hidden rounded-xl bg-[#f7efe9]">
                <img
                  src={pin.thumb_url}
                  alt={pin.filename}
                  draggable={false}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                {score !== undefined && (
                  <span className="absolute top-1.5 right-1.5 rounded-full bg-[#3a2e2b]/85 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                    {Math.round(score * 100)}%
                  </span>
                )}
                {isSelected && (
                  <span className="absolute top-1.5 left-1.5 rounded-full bg-[#ff7e9d] px-2 py-0.5 text-[10px] font-bold text-white">
                    A
                  </span>
                )}
                {isBlendB && !isSelected && (
                  <span className="absolute top-1.5 left-1.5 rounded-full bg-[#53b3d6] px-2 py-0.5 text-[10px] font-bold text-white">
                    +{blendIndex + 1}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-1 px-1">
                <span className="max-w-[78px] truncate text-[11px] font-medium text-[#6b5853]">
                  {pin.filename}
                </span>
                <div className="flex gap-0.5">
                  {pin.colors.slice(0, 3).map((hex) => (
                    <span
                      key={hex}
                      style={{ backgroundColor: hex }}
                      className="h-2.5 w-2.5 rounded-full border border-black/10"
                    />
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom-left zoom controls */}
      <div className="absolute bottom-5 left-5 z-20 flex items-center gap-1 rounded-full border border-[#ead9cf] bg-white/90 p-1 shadow-sm backdrop-blur-md">
        <button
          type="button"
          onClick={() => zoomBy(0.85)}
          title="Zoom out"
          className="rounded-full p-2 text-[#5b4944] hover:bg-[#f9ece6]"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="min-w-[46px] text-center text-xs font-semibold text-[#6b5853]">
          {Math.round(transform.scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomBy(1.18)}
          title="Zoom in"
          className="rounded-full p-2 text-[#5b4944] hover:bg-[#f9ece6]"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={fitView}
          title="Fit to screen"
          className="rounded-full p-2 text-[#5b4944] hover:bg-[#f9ece6]"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[#ead9cf] bg-white/80 px-3.5 py-1 text-xs text-[#7d6963] backdrop-blur-sm">
        Scroll to zoom · Drag to pan · Click any image to inspect or blend
      </div>
    </div>
  );
}