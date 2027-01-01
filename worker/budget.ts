import type { Env } from './index.ts';

export const HOUR_MS = 3_600_000;

export function dayOf(time: number): number {
  return Math.floor(time / (24 * HOUR_MS));
}

/** Requests made to Transitland today. */
export interface Spending {
  day: number;
  total: number;
  visitors: Record<string, { today: number; hour: number; thisHour: number }>;
}

/** Requests made to Transitland this month. Says nothing about visitors. */
interface Month {
  /** Such as "2026-12", in UTC. */
  month: string;
  total: number;
}

export const SPENDING = 'spending';
export const MONTH = 'month';

/** Counts requests to Transitland, to stay within the limits in wrangler.jsonc. */
export class Budget {
  private storage: DurableObjectStorage;
  private env: Env;
  private saved?: Promise<[Spending, Month]>;
  // Changed in place, so that requests at the same moment count together.
  private spending: Spending = { day: 0, total: 0, visitors: {} };
  private thisMonth: Month = { month: '', total: 0 };

  constructor(storage: DurableObjectStorage, env: Env) {
    this.storage = storage;
    this.env = env;
  }

  /** Call this before the others. Starts afresh on a new day or month. */
  async load(): Promise<void> {
    this.saved ??= Promise.all([this.storage.get<Spending>(SPENDING), this.storage.get<Month>(MONTH)])
      .then(([spending = this.spending, month = this.thisMonth]) => [spending, month]);
    [this.spending, this.thisMonth] = await this.saved;
    const now = Date.now();
    const day = dayOf(now);
    const month = new Date(now).toISOString().slice(0, 7);
    if (this.spending.day !== day) Object.assign(this.spending, { day, total: 0, visitors: {} });
    if (this.thisMonth.month !== month) Object.assign(this.thisMonth, { month, total: 0 });
  }

  get status() {
    const { month, total } = this.thisMonth;
    const limit = this.env.MONTHLY_REQUESTS;
    return { month, limit, limitReached: total >= limit };
  }

  /** Counts one request, or returns false if that would be too many. */
  spend(visitor: string): boolean {
    const { spending, thisMonth, env } = this;
    const hour = Math.floor(Date.now() / HOUR_MS);
    const theirs = spending.visitors[visitor] ?? { today: 0, hour, thisHour: 0 };
    if (theirs.hour !== hour) Object.assign(theirs, { hour, thisHour: 0 });
    if (
      thisMonth.total >= env.MONTHLY_REQUESTS ||
      spending.total >= env.DAILY_REQUESTS ||
      theirs.today >= env.VISITOR_DAILY_REQUESTS ||
      theirs.thisHour >= env.VISITOR_HOURLY_REQUESTS
    ) return false;
    thisMonth.total++;
    spending.total++;
    theirs.today++;
    theirs.thisHour++;
    spending.visitors[visitor] = theirs;
    Promise.all([
      this.storage.put(MONTH, thisMonth),
      this.storage.put(SPENDING, spending),
    ]).catch((e) => console.error('Could not save spending', e));
    return true;
  }
}
