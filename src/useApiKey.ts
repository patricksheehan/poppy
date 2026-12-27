import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'transitland-api-key';
// For local development only. A key built into a published app or website is public.
const BUILT_IN = process.env.EXPO_PUBLIC_TRANSITLAND_API_KEY;

/** `apiKey` is undefined until storage has been read, then "" if there is none. */
export function useApiKey() {
  const [apiKey, setApiKey] = useState<string | undefined>(BUILT_IN || undefined);

  useEffect(() => {
    if (BUILT_IN) return;
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null)
      .then((stored) => setApiKey(stored ?? ''));
  }, []);

  const saveApiKey = useCallback((key: string) => {
    setApiKey(key);
    // If storage fails, the key still works until the app closes.
    (key ? AsyncStorage.setItem(STORAGE_KEY, key) : AsyncStorage.removeItem(STORAGE_KEY)).catch(
      () => {},
    );
  }, []);

  return { apiKey, saveApiKey };
}
