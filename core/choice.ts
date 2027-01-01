import { MODES, type Mode } from './types.ts';

/** Which modes and times to show. The iOS widget has the same rules, in targets/widget/Choice.swift. */
export interface Choice {
  /** The only mode to show, with several stops. Every mode that is not hidden when missing. */
  selected?: Mode;
  /** Modes without even a button. Never all of them. */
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
  const hidden = MODES.filter((m) => Array.isArray(stored?.hidden) && stored.hidden.includes(m));
  const times: Pick<Choice, 'timetable'> = stored?.timetable === true ? { timetable: true } : {};
  if (hidden.length === MODES.length) return { hidden: [], ...times };
  const selected = MODES.find((m) => m === stored?.selected && !hidden.includes(m));
  return selected ? { selected, hidden, ...times } : { hidden, ...times };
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
 * Undefined past either end.
 */
export function stepSelected({ selected, ...rest }: Choice, step: 1 | -1): Choice | undefined {
  const order = [undefined, ...availableModes(rest)];
  const index = order.indexOf(selected) + step;
  if (index < 0 || index >= order.length) return undefined;
  const mode = order[index];
  return mode ? { selected: mode, ...rest } : rest;
}

/** Does nothing when `mode` is the last one left. */
export function toggleHidden(choice: Choice, mode: Mode): Choice {
  const { selected, hidden, ...times } = choice;
  if (hidden.includes(mode)) return { ...choice, hidden: hidden.filter((m) => m !== mode) };
  if (availableModes(choice).length === 1) return choice;
  const next = { hidden: [...hidden, mode], ...times };
  return selected && selected !== mode ? { selected, ...next } : next;
}

/** Switches between live times and scheduled times. */
export function toggleTimetable({ timetable, ...rest }: Choice): Choice {
  return timetable ? rest : { ...rest, timetable: true };
}
