import type { Project } from "../lib/types";

const PROJECT_KEY = "loopsmith:project:v1";
const BANK_KEY = "loopsmith:bank:v1";

function isProject(x: unknown): x is Project {
  const p = x as Project;
  return !!p && p.version === 1 && typeof p.bpm === "number" && !!p.tracks?.drums && Array.isArray(p.chords);
}

/** Fill fields added in later versions so older saves keep working. */
function withDefaults(p: Project): Project {
  return { ...p, meter: p.meter ?? "4/4" };
}

export function loadProject(): Project | null {
  try {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return isProject(p) ? withDefaults(p) : null;
  } catch {
    return null;
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function saveProjectSoon(p: Project) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify(p));
    } catch {
      /* storage full or disabled: autosave is best-effort */
    }
  }, 400);
}

export interface BankEntry {
  id: string;
  savedAt: number;
  project: Project;
}

export function loadBank(): BankEntry[] {
  try {
    const raw = localStorage.getItem(BANK_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((e) => isProject(e?.project)).map((e) => ({ ...e, project: withDefaults(e.project) })) : [];
  } catch {
    return [];
  }
}

export function saveBank(entries: BankEntry[]): boolean {
  try {
    localStorage.setItem(BANK_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}
