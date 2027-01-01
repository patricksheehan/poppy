import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  useWindowDimensions,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';

const WEB = Platform.OS === 'web';
const MIN_MOVE = 12; // before it counts as a swipe rather than a tap
const MIN_DISTANCE = 80;
const MIN_SPEED = 0.3; // pixels per millisecond, for a short flick
const EDGE = 24; // where browsers have their own swipe, to go back

/** 1 goes to what is on the right, and -1 to what is on the left. */
export type Step = 1 | -1;

interface Swipe {
  /** Undefined when there is nothing on that side. */
  target: (step: Step) => (() => void) | undefined;
  enabled: boolean;
}

/** Lets a finger drag a view sideways to get to the next one. Spread the result's parts over an `Animated.View`. */
export function useSwipe({ target, enabled }: Swipe) {
  const { width } = useWindowDimensions();
  const latest = useRef({ target, enabled, width });
  useEffect(() => {
    latest.current = { target, enabled, width };
  });

  const [{ x, panHandlers }] = useState(() => {
    const x = new Animated.Value(0);
    let leaving = false;
    const slideTo = (toValue: number, done?: () => void) =>
      Animated.timing(x, { toValue, duration: 140, useNativeDriver: !WEB }).start(done);

    const isSwipe = (e: GestureResponderEvent, g: PanResponderGestureState) => {
      if (!latest.current.enabled || leaving || g.numberActiveTouches !== 1) return false;
      // On the website a mouse selects text instead.
      if (WEB && (e.nativeEvent as { type?: string }).type !== 'touchmove') return false;
      const startX = g.moveX - g.dx;
      if (WEB && (startX < EDGE || startX > latest.current.width - EDGE)) return false;
      return Math.abs(g.dx) > MIN_MOVE && Math.abs(g.dx) > 2 * Math.abs(g.dy);
    };
    const release = (_: GestureResponderEvent, { dx, vx }: PanResponderGestureState) => {
      const step: Step = dx < 0 ? 1 : -1;
      const far = Math.abs(dx) > MIN_DISTANCE || (Math.abs(vx) > MIN_SPEED && vx < 0 === dx < 0);
      const go = far && dx !== 0 ? latest.current.target(step) : undefined;
      if (!go) return slideTo(0);
      // The old content leaves on one side before the new comes in from the other.
      const side = step * latest.current.width;
      leaving = true;
      slideTo(-side, () => {
        x.setValue(side);
        go();
        // Once the new content is there, or else the old would show again.
        requestAnimationFrame(() => {
          leaving = false;
          slideTo(0);
        });
      });
    };

    const { panHandlers } = PanResponder.create({
      // Before the buttons and the scroll view inside, which would otherwise keep the touch.
      onMoveShouldSetPanResponderCapture: isSwipe,
      onPanResponderMove: (_, { dx }) => {
        // Barely moves when there is nothing on that side.
        x.setValue(latest.current.target(dx < 0 ? 1 : -1) ? dx : dx / 5);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: release,
      onPanResponderTerminate: () => slideTo(0),
    });
    return { x, panHandlers };
  });

  return { panHandlers, style: { transform: [{ translateX: x }] } };
}
