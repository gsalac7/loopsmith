import { memo } from "react";
import type { DrumHit, Note } from "../lib/types";
import { DRUM_LANES } from "../lib/generators/drums";

/** Small piano-roll thumbnail of the track's content. */
export const MiniPreview = memo(function MiniPreview({ total, hits, notes, className }: { total: number; hits?: DrumHit[]; notes?: Note[]; className?: string }) {
  const W = 200, H = 34;
  if (hits) {
    const lanes = DRUM_LANES.length;
    return (
      <svg className={`mini ${className ?? ""}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        {hits.map((h, i) => (
          <rect key={i} x={(h.step / total) * W} y={(h.lane / lanes) * H} width={Math.max(1.5, W / total - 1)} height={H / lanes - 0.5} opacity={0.35 + (h.vel / 127) * 0.65} />
        ))}
      </svg>
    );
  }
  if (!notes || notes.length === 0) return <svg className={`mini ${className ?? ""}`} viewBox={`0 0 ${W} ${H}`} aria-hidden />;
  const pitches = notes.map((n) => n.pitch);
  const lo = Math.min(...pitches) - 1, hi = Math.max(...pitches) + 1;
  const rowH = H / Math.max(1, hi - lo);
  return (
    <svg className={`mini ${className ?? ""}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      {notes.map((n, i) => (
        <rect key={i} x={(n.start / total) * W} y={((hi - n.pitch) / (hi - lo)) * H - rowH / 2} width={Math.max(1.5, (n.dur / total) * W - 0.5)} height={Math.max(1.5, rowH)} rx={1} />
      ))}
    </svg>
  );
});
