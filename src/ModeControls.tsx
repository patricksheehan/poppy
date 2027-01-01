import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { availableModes, toggleHidden, toggleTimetable, type Choice } from '../core/choice.ts';
import { MODES, type Mode } from '../core/types.ts';
import { MODE_LABELS, ModeIcon } from './ModeIcon';
import { colors, pill, text } from './theme';

/** Pressing one shows only that mode, and pressing it again shows all of them. */
export function ModeButtons({ choice, onPress }: { choice: Choice; onPress: (mode: Mode) => void }) {
  const { selected } = choice;
  return (
    <>
      {availableModes(choice).map((mode) => (
        <Pressable
          key={mode}
          accessibilityRole="button"
          accessibilityLabel={`Only ${MODE_LABELS[mode].toLowerCase()}`}
          aria-selected={mode === selected}
          onPress={() => onPress(mode)}
          style={[
            styles.modeButton,
            mode === selected && styles.modeButtonSelected,
            selected && mode !== selected && styles.modeButtonOff,
          ]}
        >
          <ModeIcon mode={mode} size={26} color={mode === selected ? colors.background : colors.orange} />
        </Pressable>
      ))}
    </>
  );
}

/** For modes that someone never uses, and for the timetable. */
export function Switches({ choice, onChange }: { choice: Choice; onChange: (choice: Choice) => void }) {
  const available = availableModes(choice);
  return (
    <View style={styles.switches}>
      {MODES.map((mode) => {
        const on = available.includes(mode);
        return (
          <SwitchRow
            key={mode}
            icon={<ModeIcon mode={mode} size={24} color={colors.violet} />}
            label={MODE_LABELS[mode]}
            value={on}
            disabled={on && available.length === 1}
            onChange={() => onChange(toggleHidden(choice, mode))}
          />
        );
      })}
      <SwitchRow
        icon={<MaterialCommunityIcons name="clock" size={24} color={colors.violet} />}
        label="Scheduled times only"
        value={choice.timetable ?? false}
        onChange={() => onChange(toggleTimetable(choice))}
      />
    </View>
  );
}

interface SwitchRowProps {
  icon: ReactNode;
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: () => void;
}

function SwitchRow({ icon, label, value, disabled, onChange }: SwitchRowProps) {
  return (
    <View style={styles.switchRow}>
      {icon}
      <Text style={[text, styles.switchLabel]}>{label}</Text>
      <Switch
        accessibilityLabel={`Show ${label.toLowerCase()}`}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.orange, false: colors.divider }}
        thumbColor="#FFFFFF"
        {...WEB_SWITCH}
      />
    </View>
  );
}

// On the web the knob is teal without this. Phones ignore it.
const WEB_SWITCH: object = { activeThumbColor: '#FFFFFF' };

const styles = StyleSheet.create({
  modeButton: { ...pill, flex: 1 },
  modeButtonSelected: { backgroundColor: colors.orange },
  modeButtonOff: { opacity: 0.55 },
  switches: { width: '100%', maxWidth: 290 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switchLabel: { flex: 1, fontSize: 15 },
});
