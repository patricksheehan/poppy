import { BlurView } from 'expo-blur';
import { useEffect, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WEB } from './platform';
import { colors } from './theme';

interface BarProps {
  /** The website has only a top one. */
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
  const away = edge === 'top' ? -height : height;
  useEffect(() => {
    const animation = Animated.timing(slide, { toValue: hidden ? away : 0, duration: 220, useNativeDriver: !WEB });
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
        edge === 'top' ? styles.top : styles.bottom,
        WEB && WEB_BAR,
        { transform: [{ translateY: slide }] },
      ]}
    >
      {WEB ? (
        <View style={[StyleSheet.absoluteFill, WEB_BLUR]} />
      ) : (
        <BlurView
          tint="dark"
          intensity={50}
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={StyleSheet.absoluteFill}
        />
      )}
      <View
        style={[
          !WEB && (edge === 'top' ? styles.topTint : styles.bottomTint),
          {
            // At the bottom, half on each side, to center the content.
            paddingTop: edge === 'top' ? insets.top : insets.bottom / 2,
            paddingBottom: edge === 'top' ? 0 : insets.bottom / 2,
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

// There the blur reaches past the screen's edge, to cover what is behind the top one. That breaks it in Chrome.
const SAFARI_ON_IPHONE = WEB && typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none');

// Browsers barely blur near the edges, so there it reaches past the bar, and the mask cuts off the rest.
// Other browsers have nothing past the screen's edge, so there it fades to the background.
// The same as in public/style.css.
const WEB_BLUR: object = {
  top: SAFARI_ON_IPHONE ? -120 : 0,
  bottom: -40,
  pointerEvents: 'none',
  backdropFilter: 'blur(10px)',
  backgroundImage: `linear-gradient(${SAFARI_ON_IPHONE ? colors.barTop : colors.backgroundTop}, ${colors.barTop} 24px)`,
  maskImage: 'linear-gradient(#000 calc(100% - 40px), transparent calc(100% - 40px))',
};

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, zIndex: 1, borderColor: colors.divider },
  top: { top: 0 },
  bottom: { bottom: 0, borderTopWidth: StyleSheet.hairlineWidth },
  topTint: { backgroundColor: Platform.OS === 'ios' ? colors.barTopIos : colors.barTop },
  bottomTint: { backgroundColor: Platform.OS === 'ios' ? colors.barBottomIos : colors.barBottom },
});
