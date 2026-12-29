import { BlurView } from 'expo-blur';
import type { ComponentProps, ComponentRef, ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

const WEB = Platform.OS === 'web';

interface BarProps {
  /** What scrolls behind the bar. Android needs to know. */
  behind: ComponentRef<typeof View> | null;
  onHeight: (height: number) => void;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** A see-through bar at the top of the screen, which blurs what scrolls behind it. */
export function Bar({ behind, onHeight, style, children }: BarProps) {
  const insets = useSafeAreaInsets();
  const blurTarget: ComponentProps<typeof BlurView>['blurTarget'] = { current: behind };
  return (
    <View onLayout={(e) => onHeight(e.nativeEvent.layout.height)} style={[styles.bar, WEB && WEB_BAR]}>
      <BlurView
        tint="dark"
        intensity={50}
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={[StyleSheet.absoluteFill, WEB && WEB_BLUR]}
      />
      <View
        style={[
          !WEB && styles.tint,
          { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right },
        ]}
      >
        <View style={style}>{children}</View>
      </View>
    </View>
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
  backgroundImage: `linear-gradient(${SAFARI_ON_IPHONE ? colors.bar : colors.background}, ${colors.bar} 24px)`,
  maskImage: 'linear-gradient(#000 calc(100% - 40px), transparent calc(100% - 40px))',
};

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
  },
  tint: { backgroundColor: colors.bar },
});
