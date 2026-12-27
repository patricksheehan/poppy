import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Image } from 'react-native';
import type { Mode } from '../core/types.ts';
import { colors } from './theme';

// Free lookalikes, because Apple only allows the widget's icons on its own devices
// (see ModeIcon.ios.tsx).
const ICONS = {
  lightRail: 'tram',
  subway: 'subway',
  bus: 'bus',
} as const satisfies Record<Exclude<Mode, 'train'>, string>;

interface ModeIconProps {
  mode: Mode;
  /** Leave out when something around it already says it. */
  label?: string;
  size?: number;
  color?: string;
}

export function ModeIcon({ mode, label, size = 32, color = colors.orange }: ModeIconProps) {
  // The icon font has no train seen from the side.
  if (mode === 'train') {
    return (
      <Image
        source={require('../assets/train.png')}
        style={{ width: size, height: size }}
        tintColor={color}
        accessibilityLabel={label}
      />
    );
  }
  return (
    <MaterialCommunityIcons name={ICONS[mode]} size={size} color={color} accessibilityLabel={label} />
  );
}
