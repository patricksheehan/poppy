import { SymbolView } from 'expo-symbols';
import type { Mode } from '../core/types.ts';
import { colors } from './theme';

// The same as in the widget (targets/widget/Nearby.swift).
const SYMBOLS = {
  lightRail: 'tram.fill',
  subway: 'tram.fill.tunnel',
  train: 'train.side.front.car',
  bus: 'bus.fill',
} as const satisfies Record<Mode, string>;

interface ModeIconProps {
  mode: Mode;
  /** Leave out when something around it already says it. */
  label?: string;
  size?: number;
  color?: string;
}

export function ModeIcon({ mode, label, size = 32, color = colors.orange }: ModeIconProps) {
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
