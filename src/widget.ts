import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Place } from '../core/geocode.ts';

// Only iOS has a widget. See widget.ios.ts.

export function useWidget(_place: Place | null | undefined): void {}

/** The stored choice of modes (core/choice.ts), as JSON. */
export async function readChoice(): Promise<string | null> {
  return AsyncStorage.getItem('choice');
}

export async function writeChoice(json: string): Promise<void> {
  await AsyncStorage.setItem('choice', json);
}
