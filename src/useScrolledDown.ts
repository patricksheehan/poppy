import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

const MIN_MOVE = 8;

/**
 * Whether the last scroll was down. Starts over, at the top, when `key` changes.
 * On the web it follows the page itself, and phones need `onScroll`.
 */
export function useScrolledDown(key: string) {
  const [scrolledDown, setScrolledDown] = useState(false);
  const last = useRef(0);

  const moved = useCallback((offset: number, end: number) => {
    // Without the bounce past either end, which would count as scrolling back.
    const y = Math.max(0, Math.min(offset, end));
    if (y > 0 && Math.abs(y - last.current) < MIN_MOVE) return;
    setScrolledDown(y > last.current);
    last.current = y;
  }, []);

  useEffect(() => {
    last.current = 0;
    setScrolledDown(false);
    if (Platform.OS !== 'web') return;
    window.scrollTo(0, 0);
    const follow = () => moved(window.scrollY, document.documentElement.scrollHeight - window.innerHeight);
    window.addEventListener('scroll', follow, { passive: true });
    return () => window.removeEventListener('scroll', follow);
  }, [key, moved]);

  const onScroll = useCallback(
    ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) =>
      moved(e.contentOffset.y, e.contentSize.height - e.layoutMeasurement.height),
    [moved],
  );
  return { scrolledDown, show: () => setScrolledDown(false), onScroll: Platform.OS === 'web' ? undefined : onScroll };
}
