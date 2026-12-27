const HOUR_MS = 60 * 60_000;

/**
 * When something happened, to follow a word like "updated": "5 minutes ago"
 * within the hour, then the local time, with the date unless that is today.
 */
export function describeTime(time: number, now: number, locale?: string): string {
  if (now - time < HOUR_MS) {
    const minutes = Math.floor((now - time) / 60_000);
    if (minutes < 1) return 'just now';
    return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  }
  const then = new Date(time);
  const today = new Date(now);
  const clock: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  if (then.toDateString() === today.toDateString()) return then.toLocaleTimeString(locale, clock);
  return then.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    ...(then.getFullYear() !== today.getFullYear() && { year: 'numeric' }),
    ...clock,
  });
}
