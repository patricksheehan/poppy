import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Field, TextLink } from './controls';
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
      <TextLink label="Get a free key" url="https://www.transit.land/documentation" />
      <Field
        value={key}
        onChangeText={setKey}
        onSubmitEditing={save}
        placeholder="paste your key"
        accessibilityLabel="Transitland API key"
        autoCapitalize="none"
      />
      <Button label="Show departures" onPress={save} />
      <TextLink label="Try it with made-up times" onPress={onDemo} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20, paddingTop: 40 },
  title: { color: colors.orange, fontSize: 28 },
});
