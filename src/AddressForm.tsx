import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { findPlaces, type Place } from '../core/geocode.ts';
import { colors, text } from './theme';

export function AddressForm({ onChoose }: { onChoose: (place: Place) => void }) {
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [message, setMessage] = useState<string>();
  const [searching, setSearching] = useState(false);

  const search = async () => {
    if (!query.trim() || searching) return;
    setSearching(true);
    setMessage(undefined);
    setPlaces([]);
    try {
      const found = await findPlaces(query.trim());
      if (found.length === 1) return onChoose(found[0]);
      setPlaces(found);
      setMessage(found.length ? 'Which one?' : 'No match. Try adding the city.');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  return (
    <View style={styles.form}>
      <TextInput
        style={[text, styles.input]}
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={search}
        placeholder="street address and city"
        placeholderTextColor={colors.gray}
        accessibilityLabel="Address"
        autoComplete="street-address"
        autoCorrect={false}
        returnKeyType="search"
      />
      <Pressable accessibilityRole="button" style={styles.button} onPress={search}>
        <Text style={[text, styles.buttonText]}>{searching ? 'Searching…' : 'Find stops'}</Text>
      </Pressable>
      {message && (
        <Text style={text} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
      {places.map((place) => (
        <Pressable key={place.label} accessibilityRole="button" onPress={() => onChoose(place)}>
          <Text style={[text, styles.link]}>{place.label}</Text>
        </Pressable>
      ))}
      <Text style={[text, styles.credit]}>Address search by Photon, © OpenStreetMap contributors</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  input: { borderWidth: 1, borderColor: colors.gray, borderRadius: 8, padding: 12, textTransform: 'none' },
  button: { backgroundColor: colors.orange, borderRadius: 8, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.background },
  link: { color: colors.orange, textDecorationLine: 'underline' },
  credit: { color: colors.gray, fontSize: 13 },
});
