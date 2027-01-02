import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Background } from './Background';
import { SERVER_URL } from './config';
import { Departures } from './Departures';
import { KeyForm } from './KeyForm';
import { column } from './theme';
import { useApiKey } from './useApiKey';
import { useChoice } from './useChoice';
import { usePlace } from './usePlace';
import { useWidget } from './widget';

export default function App() {
  const [fontsReady, fontError] = useFonts({
    RobotoMono: require('../assets/RobotoMono-Regular.ttf'),
  });
  const { apiKey, saveApiKey } = useApiKey();
  const { place, savePlace } = usePlace();
  const { choice, saveChoice } = useChoice();
  useWidget(place);
  const [demo, setDemo] = useState(process.env.EXPO_PUBLIC_DEMO === '1');
  const ready =
    (fontsReady || fontError) &&
    choice !== undefined &&
    (demo || (place !== undefined && (SERVER_URL || apiKey !== undefined)));
  if (!ready) {
    return (
      <View style={styles.screen}>
        <Background />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {demo || SERVER_URL || apiKey ? (
        <Departures
          apiKey={apiKey ?? ''}
          demo={demo}
          place={place ?? null}
          choice={choice}
          onChangeChoice={saveChoice}
          onChangePlace={savePlace}
          onChangeKey={() => {
            setDemo(false);
            saveApiKey('');
          }}
        />
      ) : (
        <SafeAreaView style={styles.screen}>
          <Background />
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <KeyForm onSave={saveApiKey} onDemo={() => setDemo(true)} />
          </ScrollView>
        </SafeAreaView>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { ...column, flexGrow: 1, padding: 20 },
});
