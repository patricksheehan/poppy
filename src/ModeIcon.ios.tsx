import { SymbolView } from 'expo-symbols';
import type { Mode } from '../core/types.ts';
import { colors } from './theme';
import { TrainIcon } from './TrainIcon';

// The same as in the widget (targets/widget/Nearby.swift). All are filled, not outlines.
const SYMBOLS = {
  lightRail: 'tram.fill',
  subway: 'tram.fill.tunnel',
  bus: 'bus.fill',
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
    <SymbolView
      name={SYMBOLS[mode]}
      size={size}
      tintColor={color}
      accessible={label !== undefined}
      accessibilityRole="image"
      accessibilityLabel={label}
    />
  );
}
