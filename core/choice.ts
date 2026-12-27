import { MODES, type Mode } from './types.ts';

/** Which modes to show. The iOS widget has the same rules, in targets/widget/Choice.swift. */
export interface Choice {
  /** The only mode to show, with several stops. Every mode that is not hidden when missing. */
  selected?: Mode;
  /** Modes without even a button. Never all of them. */
  hidden: Mode[];
}

export function parseChoice(json: string | null | undefined): Choice {
  let stored: any;
  try {
    stored = JSON.parse(json ?? '{}');
  } catch {
    // Start afresh.
  }
  const hidden = MODES.filter((m) => Array.isArray(stored?.hidden) && stored.hidden.includes(m));
  if (hidden.length === MODES.length) return { hidden: [] };
  const selected = MODES.find((m) => m === stored?.selected && !hidden.includes(m));
  return selected ? { selected, hidden } : { hidden };
}

/** The modes that have a button. */
export function availableModes({ hidden }: Choice): Mode[] {
  return MODES.filter((m) => !hidden.includes(m));
}

/** Selects `mode`, or goes back to all of them if it was selected. */
export function toggleSelected({ selected, hidden }: Choice, mode: Mode): Choice {
  return selected === mode ? { hidden } : { selected: mode, hidden };
}

/** Does nothing when `mode` is the last one left. */
export function toggleHidden(choice: Choice, mode: Mode): Choice {
  const { selected, hidden } = choice;
  if (hidden.includes(mode)) return { ...choice, hidden: hidden.filter((m) => m !== mode) };
  if (availableModes(choice).length === 1) return choice;
  const next = { hidden: [...hidden, mode] };
  return selected && selected !== mode ? { selected, ...next } : next;
}
