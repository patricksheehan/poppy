import { useCallback, useEffect, useState } from 'react';
import { read, write } from './storage';

const STORAGE_KEY = 'transitland-api-key';
// For local development only. A key built into a published app or website is public.
const BUILT_IN = process.env.EXPO_PUBLIC_TRANSITLAND_API_KEY;

/** `apiKey` is undefined until storage has been read, then "" if there is none. */
export function useApiKey() {
  const [apiKey, setApiKey] = useState<string | undefined>(BUILT_IN || undefined);

  useEffect(() => {
    if (BUILT_IN) return;
    read(STORAGE_KEY).then((stored) => setApiKey(stored ?? ''));
  }, []);

  const saveApiKey = useCallback((key: string) => {
    setApiKey(key);
    write(STORAGE_KEY, key || null);
  }, []);

  return { apiKey, saveApiKey };
}
