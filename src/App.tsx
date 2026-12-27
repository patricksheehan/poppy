import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { minutesUntil, toRows, type Row } from '../core/departures.ts';
import type { Place } from '../core/geocode.ts';
import type { NearbyMode } from '../core/nearby.ts';
import type { Mode } from '../core/types.ts';
import { AddressForm } from './AddressForm';
import { PRIVACY_URL, SERVER_URL, TRANSITLAND_TERMS_URL } from './config';
import { KeyForm } from './KeyForm';
import { colors, text } from './theme';
import { useApiKey } from './useApiKey';
import { useNearby } from './useNearby';
import { usePlace } from './usePlace';
import { useWidget } from './widget';

const MODE_INFO = {
  lightRail: { label: 'Light rail', icon: 'tram' },
  subway: { label: 'Subway', icon: 'subway-variant' },
  train: { label: 'Train', icon: 'train' },
  bus: { label: 'Bus', icon: 'bus' },
} as const satisfies Record<Mode, { label: string; icon: string }>;

export default function App() {
  const [fontsReady, fontError] = useFonts({
    RobotoMono: require('../assets/RobotoMono-Regular.ttf'),
  });
  const { apiKey, saveApiKey } = useApiKey();
  const { place, savePlace } = usePlace();
  useWidget(place);
  const [demo, setDemo] = useState(process.env.EXPO_PUBLIC_DEMO === '1');
  const ready =
    (fontsReady || fontError) &&
    (demo || (place !== undefined && (SERVER_URL || apiKey !== undefined)));
  if (!ready) return <View style={styles.screen} />;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        {demo || SERVER_URL || apiKey ? (
          <Departures
            apiKey={apiKey ?? ''}
            demo={demo}
            place={place ?? null}
            onChangePlace={savePlace}
            onChangeKey={() => {
              setDemo(false);
              saveApiKey('');
            }}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <KeyForm onSave={saveApiKey} onDemo={() => setDemo(true)} />
          </ScrollView>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

interface DeparturesProps {
  apiKey: string;
  demo: boolean;
  place: Place | null;
  onChangePlace: (place: Place | null) => void;
  onChangeKey: () => void;
}

function Departures({ apiKey, demo, place, onChangePlace, onChangeKey }: DeparturesProps) {
  const { modes, updatedAt, error, locationFailed, loading, now, refresh } = useNearby(
    apiKey,
    demo,
    place,
  );
  const [enteringAddress, setEnteringAddress] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const showForm = !demo && (enteringAddress || locationFailed);
  const changePlace = (next: Place | null) => {
    setEnteringAddress(false);
    setShowInfo(false);
    onChangePlace(next);
  };
  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={loading && modes !== undefined}
            onRefresh={refresh}
            tintColor={colors.orange}
          />
        }
      >
        {error && <Text style={[text, styles.error]}>{error}</Text>}
        {showForm && <AddressForm onChoose={changePlace} />}
        {!modes && !error && !showForm && <ActivityIndicator color={colors.orange} style={styles.spinner} />}
        {modes?.map((m) => (
          <ModeSection key={m.mode} nearby={m} now={now} />
        ))}
      </ScrollView>
      <View style={styles.footer}>
        {showInfo && (
          <>
            {!demo && place && (
              <Text style={[text, styles.footerText]}>Near {place.label}</Text>
            )}
            {!demo && (
              <View style={styles.footerLinks}>
                {!locationFailed && (
                  <FooterLink
                    label={enteringAddress ? 'Cancel' : place ? 'Change address' : 'Enter an address'}
                    onPress={() => setEnteringAddress(!enteringAddress)}
                  />
                )}
                {place && <FooterLink label="Use my location" onPress={() => changePlace(null)} />}
              </View>
            )}
            {updatedAt !== undefined && (
              <Text style={[text, styles.footerText]}>
                {!demo && `Updated ${ago(now - updatedAt)}\n`}
                <Text style={styles.scheduled}>Red underlined times</Text> are from the timetable, not live
              </Text>
            )}
            {(demo || !SERVER_URL) && (
              <FooterLink label={demo ? 'Use real times' : 'Change API key'} onPress={onChangeKey} />
            )}
            <FooterLink label="Privacy" url={PRIVACY_URL} />
          </>
        )}
        {demo && <Text style={[text, styles.footerText]}>Made-up times, not real departures</Text>}
        <View style={styles.footerLinks}>
          {/* Stays visible, as Transitland's terms ask. */}
          <FooterLink label="Data from Transitland" url={TRANSITLAND_TERMS_URL} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Information and settings"
            aria-expanded={showInfo}
            onPress={() => setShowInfo(!showInfo)}
            hitSlop={10}
          >
            <MaterialCommunityIcons
              name={showInfo ? 'close-circle-outline' : 'information-outline'}
              size={26}
              color={colors.orange}
            />
          </Pressable>
        </View>
      </View>
    </>
  );
}

/** Opens `url`, or else calls `onPress`. */
function FooterLink({ label, ...action }: { label: string } & ({ onPress: () => void } | { url: string })) {
  const isLink = 'url' in action;
  return (
    <Pressable
      accessibilityRole={isLink ? 'link' : 'button'}
      onPress={isLink ? () => Linking.openURL(action.url).catch(() => {}) : action.onPress}
      hitSlop={8}
    >
      <Text style={[text, styles.footerText, styles.link]}>{label}</Text>
    </Pressable>
  );
}

function ModeSection({ nearby, now }: { nearby: NearbyMode; now: number }) {
  const { mode, stop, departures, error } = nearby;
  const { label, icon } = MODE_INFO[mode];
  const rows = toRows(departures, now);
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <MaterialCommunityIcons name={icon} size={32} color={colors.orange} accessibilityLabel={label} />
        <View style={styles.headerText}>
          <Text style={[text, styles.stopName]} accessibilityRole="header">
            {stop?.name ?? label}
          </Text>
          {stop && (
            <Text style={[text, styles.distance]}>{miles(stop.distanceMeters)} miles away</Text>
          )}
        </View>
      </View>
      {rows.map((row) => (
        <DepartureRow key={row.key} row={row} now={now} />
      ))}
      {rows.length === 0 && (
        <Text style={[text, styles.empty]}>
          {error ?? (stop ? 'No departures in the next 2 hours' : 'None nearby')}
        </Text>
      )}
    </View>
  );
}

function DepartureRow({ row, now }: { row: Row; now: number }) {
  return (
    <View style={styles.row}>
      <View style={[styles.swatch, { backgroundColor: row.color ?? colors.violet }]} />
      <Text style={[text, styles.destination]}>
        {row.route ? `${row.route} ` : ''}
        {row.destination}
      </Text>
      <Text style={[text, styles.times]}>
        {row.departures.map((d, i) => (
          <Fragment key={i}>
            {i > 0 && ', '}
            <Text style={!d.realtime && styles.scheduled}>{minutesUntil(d.time, now)}</Text>
          </Fragment>
        ))}
      </Text>
    </View>
  );
}

function miles(meters: number): string {
  return (meters / 1609.34).toFixed(1);
}

function ago(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? 'just now' : `${minutes} min ago`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  error: { color: colors.orange },
  spinner: { marginTop: 80 },
  section: { gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  headerText: { flex: 1 },
  stopName: { color: colors.orange, fontSize: 20 },
  distance: { color: colors.orange, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  swatch: { width: 5, alignSelf: 'stretch', borderRadius: 2 },
  destination: { flex: 1 },
  times: { textAlign: 'right' },
  scheduled: { color: colors.red, textDecorationLine: 'underline' },
  empty: { color: colors.gray, fontSize: 15 },
  footer: { padding: 8, gap: 6, alignItems: 'center' },
  footerLinks: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  footerText: { color: colors.orange, fontSize: 13, textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
