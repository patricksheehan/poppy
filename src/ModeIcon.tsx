import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { Mode } from '../core/types.ts';
import { colors } from './theme';

// Apple only allows the widget's icons on its own devices (see ModeIcon.ios.tsx).
const ICONS = {
  lightRail: 'tram',
  subway: 'subway-variant',
  train: 'train',
  bus: 'bus',
} as const satisfies Record<Mode, string>;

export function ModeIcon({ mode, label }: { mode: Mode; label: string }) {
  return (
    <MaterialCommunityIcons name={ICONS[mode]} size={32} color={colors.orange} accessibilityLabel={label} />
  );
}
