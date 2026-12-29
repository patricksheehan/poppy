import { useCallback, useRef, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const MIN_MOVE = 8;

/** Whether the last scroll was down. */
export function useScrolledDown() {
  const [scrolledDown, setScrolledDown] = useState(false);
  const last = useRef(0);

  const onScroll = useCallback(({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Without the bounce past either end, which would count as scrolling back.
    const end = e.contentSize.height - e.layoutMeasurement.height;
    const y = Math.max(0, Math.min(e.contentOffset.y, end));
    if (y > 0 && Math.abs(y - last.current) < MIN_MOVE) return;
    setScrolledDown(y > last.current);
    last.current = y;
  }, []);

  /** For when the content changes and starts at the top. */
  const reset = useCallback(() => {
    last.current = 0;
    setScrolledDown(false);
  }, []);

  return { scrolledDown, onScroll, reset };
}
