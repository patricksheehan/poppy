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

const SIZE = 32;

export function ModeIcon({ mode, label }: { mode: Mode; label: string }) {
  // The icon font has no train seen from the side.
  if (mode === 'train') {
    return (
      <Image
        source={require('../assets/train.png')}
        style={{ width: SIZE, height: SIZE }}
        tintColor={colors.orange}
        accessibilityLabel={label}
      />
    );
  }
  return (
    <MaterialCommunityIcons name={ICONS[mode]} size={SIZE} color={colors.orange} accessibilityLabel={label} />
  );
}
