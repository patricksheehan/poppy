import AsyncStorage from '@react-native-async-storage/async-storage';

/** Null when there is nothing, or storage fails. */
export function read(key: string): Promise<string | null> {
  return AsyncStorage.getItem(key).catch(() => null);
}

/** Null removes it. If storage fails, the value is only forgotten when the app closes. */
export function write(key: string, value: string | null): void {
  (value === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, value)).catch(() => {});
}
