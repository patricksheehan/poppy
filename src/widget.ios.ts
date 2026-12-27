import { ExtensionStorage } from '@bacons/apple-targets';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Place } from '../core/geocode.ts';
import { SERVER_URL } from './config';

// Also in app.json. The widget reads these in targets/widget/Nearby.swift.
const storage = new ExtensionStorage('group.pjsheehan.Poppy');

/** Tells the Home Screen widget which server and address to use. `place` is as in usePlace. */
export function useWidget(place: Place | null | undefined): void {
  useEffect(() => {
    if (place === undefined) return; // not read yet
    storage.set('serverUrl', SERVER_URL || undefined);
    storage.set('place', place ? { ...place } : undefined);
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
