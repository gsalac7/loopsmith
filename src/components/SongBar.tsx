import { useEffect, useRef } from "react";
import type { TrackKind } from "../lib/types";
import { TRACK_KINDS, totalSteps } from "../lib/types";
import { usePlayhead, useStore } from "../store/useStore";
import {
  addSection, autoArrangeSong, duplicateSection, moveSection, removeSection, updateSection,
} from "../store/actions";
import { formatTime, SECTION_TYPES, songSeconds, songSegments, type Section, type SectionType, type Variant, VARIANT_LABELS } from "../lib/song";
import { TRACK_META } from "../lib/trackMeta";
import { engine } from "../audio/engine";
import { Menu, Seg } from "./ui";

/** Stable empty list: a fresh [] in a store selector would re-render forever. */
const NO_SECTIONS: Section[] = [];

/** Song timeline: sections as blocks sized by length. Click to edit, double-click to play from there. */
export function SongBar() {
  const sections = useStore((s) => s.project.song?.sections ?? NO_SECTIONS);
  const songMode = useStore((s) => s.songMode);
  const selected = useStore((s) => s.selectedSection);
  const project = useStore((s) => s.project);
  const { set } = useStore.getState();
  const totalLoops = sections.reduce((n, s) => n + s.loops, 0);

  const playFrom = (id: string) => {
    const seg = songSegments(useStore.getState().project).find((x) => x.section.id === id && x.loop === 0);
    set({ songMode: true });
    engine.play(seg?.start ?? 0);
  };

  return (
    <div className={`songbar ${songMode ? "on" : ""}`}>
      <Seg label="Playback mode" value={songMode ? "song" : "loop"} onChange={(v) => set({ songMode: v === "song" && sections.length > 0 })}
        options={[
          { value: "loop", label: "🔁 Loop", title: "Play the loop over and over while you work on it" },
          { value: "song", label: "🎬 Song", title: sections.length ? "Play the whole arrangement" : "Arrange a song first" },
        ]} />
      {sections.length === 0 ? (
        <div className="song-empty">
          <span>Turn this loop into a full song with an intro, verses, hooks and an ending.</span>
          <button className="btn primary small" onClick={autoArrangeSong}>✨ Arrange a song</button>
        </div>
      ) : (
        <div className="song-timeline" role="list" aria-label="Song sections">
          {sections.map((s) => (
            <div key={s.id} className={`section-block ${s.type} ${selected === s.id ? "selected" : ""}`} style={{ flexGrow: s.loops }} role="listitem">
              <button
                className="section-btn"
                onClick={() => set({ selectedSection: selected === s.id ? null : s.id })}
                onDoubleClick={() => playFrom(s.id)}
                title={`${SECTION_TYPES[s.type].desc}. Click to edit, double-click to play from here.`}
              >
                <span className="section-name">{SECTION_TYPES[s.type].emoji} {s.name}</span>
                {s.loops > 1 && <span className="section-loops">×{s.loops}</span>}
                <span className="section-parts" aria-hidden>
                  {TRACK_KINDS.map((k) => <i key={k} className={`${k} ${s.parts[k]}`} />)}
                </span>
              </button>
              {selected === s.id && <SectionEditor section={s} onClose={() => set({ selectedSection: null })} onPlay={() => playFrom(s.id)} />}
            </div>
          ))}
          {songMode && <SongPlayhead totalSteps={totalLoops * totalSteps(project)} />}
        </div>
      )}
      {sections.length > 0 && (
        <div className="song-tools">
          <span className="song-length mono" title="Song length">{formatTime(songSeconds(project))}</span>
          <Menu label="+ Section">
            {(close) => (
              <>
                {(Object.keys(SECTION_TYPES) as SectionType[]).map((t) => (
                  <button key={t} onClick={() => { addSection(t); close(); }}>
                    {SECTION_TYPES[t].emoji} {SECTION_TYPES[t].name}
                    <span className="menu-desc">{SECTION_TYPES[t].desc}</span>
                  </button>
                ))}
              </>
            )}
          </Menu>
          <button className="btn small" onClick={autoArrangeSong} title="Replace the arrangement with a fresh one for this genre">✨ Re-arrange</button>
        </div>
      )}
    </div>
  );
}

function SongPlayhead({ totalSteps: total }: { totalSteps: number }) {
  const songStep = usePlayhead((s) => s.songStep);
  if (songStep < 0 || total === 0) return null;
  return <div className="song-playhead" style={{ left: `${(songStep / total) * 100}%` }} aria-hidden />;
}

const VARIANTS: Variant[] = ["off", "light", "full", "alt"];

function SectionEditor({ section, onClose, onPlay }: { section: Section; onClose: () => void; onPlay: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest(".section-btn") && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  return (
    <div className="section-editor" ref={ref} onPointerDown={(e) => e.stopPropagation()}>
      <div className="se-head">
        <input type="text" value={section.name} aria-label="Section name" onChange={(e) => updateSection(section.id, { name: e.target.value }, "name")} />
        <select value={section.type} aria-label="Section type" onChange={(e) => {
          const type = e.target.value as SectionType;
          updateSection(section.id, { type, name: SECTION_TYPES[type].name, parts: { ...SECTION_TYPES[type].parts }, fill: SECTION_TYPES[type].fill });
        }}>
          {(Object.keys(SECTION_TYPES) as SectionType[]).map((t) => <option key={t} value={t}>{SECTION_TYPES[t].emoji} {SECTION_TYPES[t].name}</option>)}
        </select>
      </div>
      <p className="note-text">{SECTION_TYPES[section.type].desc}.</p>
      <div className="se-row">
        <span>Length</span>
        <div className="stepper">
          <button onClick={() => updateSection(section.id, { loops: Math.max(1, section.loops - 1) })} aria-label="Shorter">−</button>
          <span className="mono">{section.loops}× loop</span>
          <button onClick={() => updateSection(section.id, { loops: Math.min(8, section.loops + 1) })} aria-label="Longer">+</button>
        </div>
        <label className="check" title="A drum fill on the last bar, leading into the next section">
          <input type="checkbox" checked={section.fill} onChange={(e) => updateSection(section.id, { fill: e.target.checked })} /> Fill at end
        </label>
      </div>
      <div className="se-parts">
        {TRACK_KINDS.map((k: TrackKind) => (
          <div key={k} className={`se-part ${k}`}>
            <span className="se-track"><span className="dot" /> {TRACK_META[k].name}</span>
            <Seg label={`${TRACK_META[k].name} in this section`} value={section.parts[k]}
              onChange={(v) => updateSection(section.id, { parts: { ...section.parts, [k]: v } })}
              options={VARIANTS.map((v) => ({ value: v, label: VARIANT_LABELS[k][v] }))} />
          </div>
        ))}
      </div>
      <div className="se-actions">
        <button className="btn small" onClick={onPlay}>▶ Play from here</button>
        <button className="icon-btn" onClick={() => moveSection(section.id, -1)} title="Move earlier" aria-label="Move earlier">←</button>
        <button className="icon-btn" onClick={() => moveSection(section.id, 1)} title="Move later" aria-label="Move later">→</button>
        <button className="btn small" onClick={() => duplicateSection(section.id)}>Duplicate</button>
        <button className="btn small danger" onClick={() => removeSection(section.id)}>Delete</button>
      </div>
    </div>
  );
}
