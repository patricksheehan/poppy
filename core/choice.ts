import { MODES, type Mode } from './types.ts';

/** Which modes and times to show. The iOS widget has the same rules, in targets/widget/Choice.swift. */
export interface Choice {
  /** The only mode to show, with several stops. Every mode that is not hidden when missing. */
  selected?: Mode;
  /** Modes without even a button. Never all that could have one. */
  hidden: Mode[];
  /** Show scheduled times only. Live times only when missing. */
  timetable?: true;
}

export function parseChoice(json: string | null | undefined): Choice {
  let stored: any;
  try {
    stored = JSON.parse(json ?? '{}');
  } catch {
    // Start afresh.
  }
  const listed = MODES.filter((m) => Array.isArray(stored?.hidden) && stored.hidden.includes(m));
  const hidden = listed.length < MODES.length ? listed : [];
  const selected = availableModes({ hidden }).find((m) => m === stored?.selected);
  return { ...(selected && { selected }), hidden, ...(stored?.timetable === true && { timetable: true }) };
}

/** The modes that have a button. */
export function availableModes({ hidden }: Choice): Mode[] {
  return MODES.filter((m) => !hidden.includes(m));
}

/** Selects `mode`, or goes back to all of them if it was selected. */
export function toggleSelected({ selected, ...rest }: Choice, mode: Mode): Choice {
  return selected === mode ? rest : { selected: mode, ...rest };
}

/**
 * What a swipe goes to: all modes come first, and then each one in the order of the buttons.
 * Past either end it starts again at the other.
 */
export function stepSelected({ selected, ...rest }: Choice, step: 1 | -1): Choice {
  const order = [undefined, ...availableModes(rest)];
  const mode = order[(order.indexOf(selected) + step + order.length) % order.length];
  return mode ? { selected: mode, ...rest } : rest;
}

/** Gives `mode` a button or takes it away. Does nothing when it is the last one left. */
export function toggleHidden(choice: Choice, mode: Mode): Choice {
  const { selected, ...rest } = choice;
  const available = availableModes(choice);
  if (!available.includes(mode)) return { ...choice, hidden: rest.hidden.filter((m) => m !== mode) };
  if (available.length === 1) return choice;
  const next: Choice = { ...rest, hidden: [...rest.hidden, mode] };
  return selected && selected !== mode ? { selected, ...next } : next;
}

/** Switches between live times and scheduled times. */
export function toggleTimetable({ timetable, ...rest }: Choice): Choice {
  return timetable ? rest : { ...rest, timetable: true };
}
