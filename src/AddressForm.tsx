import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { findPlaces, type Place } from '../core/geocode.ts';
import { Button, Field, TextLink } from './controls';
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
      <Field
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={search}
        placeholder="street address and city"
        accessibilityLabel="Address"
        autoComplete="street-address"
        returnKeyType="search"
      />
      <Button label={searching ? 'Searching…' : 'Find stops'} onPress={search} />
      {message && (
        <Text style={text} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
      {places.map((place) => (
        <TextLink key={place.label} label={place.label} onPress={() => onChoose(place)} />
      ))}
      <Text style={[text, styles.credit]}>Address search by Photon, © OpenStreetMap contributors</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  credit: { color: colors.gray, fontSize: 13 },
});
