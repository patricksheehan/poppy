import type { Place } from '../core/geocode.ts';

/** Only iOS has a widget. See widget.ios.ts. */
export function useWidget(_place: Place | null | undefined): void {}
