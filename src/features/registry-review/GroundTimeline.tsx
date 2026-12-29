import { useEffect, useRef, useState } from "react";
import type { ReviewTimeline } from "@/lib/registryReview/content";
import { MAP } from "./mapStyle";

const TONE: Record<ReviewTimeline["bands"][number]["tone"], { bg: string; fg: string }> = {
  former: { bg: "#CFC8B6", fg: MAP.ink },
  open: { bg: "#E6C468", fg: MAP.ink },
  project: { bg: MAP.project, fg: "#FFFFFF" },
  other: { bg: MAP.ink, fg: "#FFFFFF" },
  neutral: { bg: "#E9E4D4", fg: MAP.ink },
};
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/**
 * Barra a escala de quién tuvo el terreno, unida a la lista de hechos. La barra
 * mide el tiempo; la lista usa el espacio que necesita el texto.
 */
export function GroundTimeline({ data }: { data: ReviewTimeline }) {
  const list = useRef<HTMLOListElement>(null);
  const lines = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<{ height: number; gap: number; rows: number[] }>({
    height: 0,
    gap: 0,
    rows: [],
  });
  const span = ms(data.to) - ms(data.from);
  const at = (iso: string) => Math.min(1, Math.max(0, (ms(iso) - ms(data.from)) / span));

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () =>
      setBox({
        height: el.offsetHeight,
        gap: (lines.current?.clientWidth ?? 0) - 6,
        rows: Array.from(el.children, (li) => (li as HTMLElement).offsetTop + 12),
      });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div>
      <h3 className="font-serif text-2xl text-content">{data.title}</h3>
      {data.intro && (
        <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-content-muted">
          {data.intro}
        </p>
      )}
      <div className="mt-6 grid grid-cols-[34px_36px_minmax(0,1fr)] sm:grid-cols-[40px_64px_minmax(0,1fr)]">
        <div className="relative" aria-hidden="true">
          {data.bands.map((b) => {
            const top = at(b.from) * 100;
            const size = (at(b.to) - at(b.from)) * 100;
            const fits = !!b.label && (size / 100) * box.height > b.label.length * 7.4;
            return (
              <div
                key={b.from + b.tone}
                className="absolute inset-x-0 grid place-items-center overflow-hidden"
                style={{ top: `${top}%`, height: `${size}%`, background: TONE[b.tone].bg }}
              >
                {fits && (
                  <span
                    className="rotate-180 whitespace-nowrap text-[13px] font-medium [writing-mode:vertical-rl]"
                    style={{ color: TONE[b.tone].fg }}
                  >
                    {b.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <svg ref={lines} className="h-full w-full overflow-visible" aria-hidden="true">
          {box.rows.map((y, i) => {
            const e = data.events[i];
            if (!e?.date) return null;
            const from = at(e.date) * box.height;
            return (
              <polyline
                key={i}
                points={`0,${from} 8,${from} ${box.gap - 8},${y} ${box.gap},${y}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                className="text-content-subtle"
              />
            );
          })}
        </svg>
        <ol ref={list} className="relative space-y-5">
          {data.events.map((e) => (
            <li key={e.label + e.text}>
              <p className="flex items-center gap-2 text-[15px] font-semibold text-content">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full border"
                  style={{
                    background: e.date ? TONE[e.tone].bg : "transparent",
                    borderColor: MAP.ink,
                    borderStyle: e.date ? "solid" : "dashed",
                  }}
                />
                {e.label}
              </p>
              <p className="mt-0.5 max-w-[60ch] text-[15px] leading-relaxed text-content-muted">
                {e.text}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
