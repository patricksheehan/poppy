import { ExtensionStorage } from '@bacons/apple-targets';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Place } from '../core/geocode.ts';
import { SERVER_URL } from './config';

const SHARED = {
  accessGroup: '9ZW3R444U6.pjsheehan.Poppy.shared', // also in app.json
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK, // so it works while locked
};

/** The chosen modes. The widget's buttons also change this, in targets/widget/Choice.swift. */
export async function readChoice(): Promise<string | null> {
  return SecureStore.getItem('choice', SHARED);
}

export async function writeChoice(json: string): Promise<void> {
  SecureStore.setItem('choice', json, SHARED);
}

/** The widget reads this in targets/widget/Nearby.swift. */
function share(settings: { serverUrl?: string; place?: Place }) {
  try {
    SecureStore.setItem('widget', JSON.stringify(settings), SHARED);
  } catch (e) {
    console.warn('Could not share settings with the widget', e); // e.g. in Expo Go
  }
}

/** Tells the Home Screen widget which server and address to use. `place` is as in usePlace. */
export function useWidget(place: Place | null | undefined): void {
  useEffect(() => {
    if (place === undefined) return; // not read yet
    share({ serverUrl: SERVER_URL || undefined, place: place ?? undefined });
    ExtensionStorage.reloadWidget();
  }, [place]);

  useEffect(() => {
    // The Home Screen is about to be seen, and the modes or location access may have changed.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') ExtensionStorage.reloadWidget();
    });
    return () => subscription.remove();
  }, []);
}
