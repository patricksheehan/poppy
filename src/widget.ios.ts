import { ExtensionStorage } from '@bacons/apple-targets';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Place } from '../core/geocode.ts';
import { SERVER_URL } from './config';

/** The widget reads this in targets/widget/Nearby.swift. */
function share(settings: { serverUrl?: string; place?: Place }) {
  try {
    SecureStore.setItem('widget', JSON.stringify(settings), {
      accessGroup: '9ZW3R444U6.pjsheehan.Poppy.shared', // also in app.json
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK, // so it works while locked
    });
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
    // The Home Screen is about to be seen, and location may have just been allowed.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') ExtensionStorage.reloadWidget();
    });
    return () => subscription.remove();
  }, []);
}
