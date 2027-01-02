import { BlurView } from 'expo-blur';
import { useEffect, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

interface BarProps {
  /** What scrolls behind the bar. Android needs to know. */
  behind: ComponentRef<typeof View> | null;
  onHeight: (height: number) => void;
  /** Slides it off the screen. */
  hidden?: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** A see-through bar at the bottom of the app's screen, which blurs what scrolls behind it. The website has none. */
export function Bar({ behind, onHeight, hidden = false, style, children }: BarProps) {
  const insets = useSafeAreaInsets();
  const blurTarget: ComponentProps<typeof BlurView>['blurTarget'] = { current: behind };
  const [height, setHeight] = useState(0);
  const [slide] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(slide, { toValue: hidden ? height : 0, duration: 220, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [slide, hidden, height]);
  return (
    <Animated.View
      onLayout={(e) => {
        setHeight(e.nativeEvent.layout.height);
        onHeight(e.nativeEvent.layout.height);
      }}
      style={[styles.bar, { transform: [{ translateY: slide }] }]}
    >
      <BlurView
        tint="dark"
        intensity={50}
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.tint,
          {
            // Half on each side, to center the content.
            paddingVertical: insets.bottom / 2,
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

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    borderColor: colors.divider,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tint: { backgroundColor: Platform.OS === 'ios' ? colors.barBottomIos : colors.barBottom },
});
