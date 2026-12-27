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

export function ModeIcon({ mode, label }: { mode: Mode; label: string }) {
  return (
    <SymbolView
      name={SYMBOLS[mode]}
      size={32}
      tintColor={colors.orange}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    />
  );
}
