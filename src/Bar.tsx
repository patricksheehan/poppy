import { BlurView } from 'expo-blur';
import type { ComponentProps, ComponentRef, ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

interface BarProps {
  edge: 'top' | 'bottom';
  /** What scrolls behind the bar. Android needs to know. */
  behind: ComponentRef<typeof View> | null;
  onHeight: (height: number) => void;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** A see-through bar at the top or bottom of the screen, which blurs what scrolls behind it. */
export function Bar({ edge, behind, onHeight, style, children }: BarProps) {
  const insets = useSafeAreaInsets();
  const blurTarget: ComponentProps<typeof BlurView>['blurTarget'] = { current: behind };
  return (
    <View
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      style={[styles.bar, edge === 'top' ? styles.top : styles.bottom]}
    >
      <BlurView
        tint="dark"
        intensity={50}
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={[StyleSheet.absoluteFill, Platform.OS === 'web' && WEB_BLUR[edge]]}
      />
      <View
        style={[
          styles.tint,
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
    </View>
  );
}

// Browsers barely blur near the edges, so there it reaches past the bar, and the mask cuts off the rest.
// Nothing is past the screen's edge, so there it fades to the background.
// The same as in public/style.css.
const webBlur = (inner: 'top' | 'bottom'): object => ({
  [inner]: -40,
  pointerEvents: 'none',
  backgroundImage: `linear-gradient(to ${inner}, ${colors.background}, transparent 24px)`,
  maskImage: `linear-gradient(to ${inner}, #000 calc(100% - 40px), transparent calc(100% - 40px))`,
});
const WEB_BLUR = { top: webBlur('bottom'), bottom: webBlur('top') };

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, zIndex: 1, borderColor: colors.divider },
  top: { top: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  bottom: { bottom: 0, borderTopWidth: StyleSheet.hairlineWidth },
  tint: { backgroundColor: colors.bar },
});
