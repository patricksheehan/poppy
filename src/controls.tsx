import { Linking, Pressable, StyleSheet, Text, TextInput, type TextInputProps } from 'react-native';
import { colors, text } from './theme';

type Action = { onPress: () => void } | { url: string };

/** Opens `url`, or else calls `onPress`. */
export function TextLink({ label, small, ...action }: { label: string; small?: boolean } & Action) {
  const isLink = 'url' in action;
  return (
    <Pressable
      accessibilityRole={isLink ? 'link' : 'button'}
      onPress={isLink ? () => Linking.openURL(action.url).catch(() => {}) : action.onPress}
      hitSlop={8}
    >
      <Text style={[text, styles.link, small && styles.small]}>{label}</Text>
    </Pressable>
  );
}

export function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
      <Text style={[text, styles.buttonText]}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  return (
    <TextInput style={[text, styles.field]} placeholderTextColor={colors.gray} autoCorrect={false} {...props} />
  );
}

const styles = StyleSheet.create({
  link: { color: colors.orange, textDecorationLine: 'underline' },
  small: { fontSize: 13, textAlign: 'center' },
  button: { backgroundColor: colors.orange, borderRadius: 8, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.background },
  field: { borderWidth: 1, borderColor: colors.gray, borderRadius: 8, padding: 12, textTransform: 'none' },
});
