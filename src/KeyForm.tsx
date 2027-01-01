import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, text } from './theme';

interface Props {
  onSave: (key: string) => void;
  onDemo: () => void;
}

export function KeyForm({ onSave, onDemo }: Props) {
  const [key, setKey] = useState('');
  const save = () => {
    if (key.trim()) onSave(key.trim());
  };
  return (
    <View style={styles.form}>
      <Text style={[text, styles.title]}>Poppy</Text>
      <Text style={text}>
        Shows when the next light rail, subway, train and bus leave near you. It needs a free Transitland
        API key, which is kept only on this device.
      </Text>
      <Pressable
        accessibilityRole="link"
        onPress={() => Linking.openURL('https://www.transit.land/documentation')}
      >
        <Text style={[text, styles.link]}>Get a free key</Text>
      </Pressable>
      <TextInput
        style={[text, styles.input]}
        value={key}
        onChangeText={setKey}
        onSubmitEditing={save}
        placeholder="paste your key"
        placeholderTextColor={colors.gray}
        accessibilityLabel="Transitland API key"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Pressable accessibilityRole="button" style={styles.button} onPress={save}>
        <Text style={[text, styles.buttonText]}>Show departures</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onDemo}>
        <Text style={[text, styles.link]}>Try it with made-up times</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20, paddingTop: 40 },
  title: { color: colors.orange, fontSize: 28 },
  link: { color: colors.orange, textDecorationLine: 'underline' },
  input: { borderWidth: 1, borderColor: colors.gray, borderRadius: 8, padding: 12, textTransform: 'none' },
  button: { backgroundColor: colors.orange, borderRadius: 8, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.background },
});
