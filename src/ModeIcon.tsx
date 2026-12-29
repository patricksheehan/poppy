import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { Mode } from '../core/types.ts';
import { colors } from './theme';
import { TrainIcon } from './TrainIcon';

// Free lookalikes, because Apple only allows the widget's icons on its own devices
// (see ModeIcon.ios.tsx). All are filled, not outlines.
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
  if (mode === 'train') return <TrainIcon size={size} color={color} label={label} />;
  return (
    <MaterialCommunityIcons name={ICONS[mode]} size={size} color={color} accessibilityLabel={label} />
  );
}
