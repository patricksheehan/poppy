import { BlurView } from 'expo-blur';
import { useEffect, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

const WEB = Platform.OS === 'web';

interface BarProps {
  edge: 'top' | 'bottom';
  /** What scrolls behind the bar. Android needs to know. */
  behind: ComponentRef<typeof View> | null;
  onHeight: (height: number) => void;
  /** Slides it off the screen. */
  hidden?: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** A see-through bar at the top or bottom of the screen, which blurs what scrolls behind it. */
export function Bar({ edge, behind, onHeight, hidden = false, style, children }: BarProps) {
  const insets = useSafeAreaInsets();
  const blurTarget: ComponentProps<typeof BlurView>['blurTarget'] = { current: behind };
  const [height, setHeight] = useState(0);
  const [slide] = useState(() => new Animated.Value(0));
  const away = (height + PAST_SCREEN) * (edge === 'top' ? -1 : 1);
  useEffect(() => {
    const animation = Animated.timing(slide, {
      toValue: hidden ? away : 0,
      duration: 220,
      useNativeDriver: !WEB,
    });
    animation.start();
    return () => animation.stop();
  }, [slide, hidden, away]);
  return (
    <Animated.View
      onLayout={(e) => {
        setHeight(e.nativeEvent.layout.height);
        onHeight(e.nativeEvent.layout.height);
      }}
      style={[
        styles.bar,
        WEB && WEB_BAR,
        edge === 'top' ? styles.top : styles.bottom,
        { transform: [{ translateY: slide }] },
      ]}
    >
      <BlurView
        tint="dark"
        intensity={50}
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={[StyleSheet.absoluteFill, WEB && WEB_BLUR[edge]]}
      />
      <View
        style={[
          !WEB && styles.tint,
          {
            paddingTop: edge === 'top' ? insets.top : 0,
            paddingBottom: edge === 'bottom' ? insets.bottom : 0,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={style}>{children}</View>
      </View>
    </Animated.View>
  );
}

// On the web the page itself scrolls, so that it shows behind Safari's own bars on iPhone.
const WEB_BAR: object = { position: 'fixed' };

// There the blur reaches past the screen's edge, to cover what is behind those bars. That breaks it in Chrome.
const SAFARI_ON_IPHONE = WEB && typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none');
const PAST_SCREEN = SAFARI_ON_IPHONE ? 120 : 0;

// Browsers barely blur near the edges, so there it reaches past the bar, and the mask cuts off the rest.
// The same as in public/style.css.
const webBlur = (edge: 'top' | 'bottom'): object => {
  const inner = edge === 'top' ? 'bottom' : 'top';
  // Other browsers have nothing past the screen's edge, so there it fades to the background.
  const outside = SAFARI_ON_IPHONE ? colors.bar : colors.background;
  return {
    [edge]: -PAST_SCREEN,
    [inner]: -40,
    pointerEvents: 'none',
    backgroundImage: `linear-gradient(to ${inner}, ${outside}, ${colors.bar} 24px)`,
    maskImage: `linear-gradient(to ${inner}, #000 calc(100% - 40px), transparent calc(100% - 40px))`,
  };
};
const WEB_BLUR = { top: webBlur('top'), bottom: webBlur('bottom') };

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, zIndex: 1, borderColor: colors.divider },
  top: { top: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  bottom: { bottom: 0, borderTopWidth: StyleSheet.hairlineWidth },
  tint: { backgroundColor: colors.bar },
});
