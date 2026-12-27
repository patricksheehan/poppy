import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { minutesUntil, toRows, type Row } from '../core/departures.ts';
import type { NearbyMode } from '../core/nearby.ts';
import type { Mode } from '../core/types.ts';
import { DEMO, useNearby } from './useNearby';

const MODE_INFO = {
  bus: { label: 'Bus', icon: 'bus' },
  lightRail: { label: 'Light rail', icon: 'tram' },
  train: { label: 'Train', icon: 'train' },
} as const satisfies Record<Mode, { label: string; icon: string }>;

export default function App() {
  const [fontsReady, fontError] = useFonts({
    RobotoMono: require('../assets/RobotoMono-Regular.ttf'),
  });
  const { modes, updatedAt, error, loading, now, refresh } = useNearby();
  if (!fontsReady && !fontError) return <View style={styles.screen} />;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={loading && modes !== undefined}
              onRefresh={refresh}
              tintColor={colors.orange}
            />
          }
        >
          {error && <Text style={[styles.text, styles.error]}>{error}</Text>}
          {!modes && !error && <ActivityIndicator color={colors.orange} style={styles.spinner} />}
          {modes?.map((m) => (
            <ModeSection key={m.mode} nearby={m} now={now} />
          ))}
        </ScrollView>
        {updatedAt !== undefined && (
          <Text style={[styles.text, styles.footer]}>
            {DEMO ? 'Demo data, not real departures' : `Updated ${ago(now - updatedAt)}`}
            {'\n'}
            <Text style={styles.scheduled}>Gray times are from the timetable, not live</Text>
          </Text>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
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
          <Text style={[styles.text, styles.stopName]} accessibilityRole="header">
            {stop?.name ?? label}
          </Text>
          {stop && (
            <Text style={[styles.text, styles.distance]}>{miles(stop.distanceMeters)} miles away</Text>
          )}
        </View>
      </View>
      {rows.map((row) => (
        <DepartureRow key={row.key} row={row} now={now} />
      ))}
      {rows.length === 0 && (
        <Text style={[styles.text, styles.empty]}>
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
      <Text style={[styles.text, styles.destination]}>
        {row.route ? `${row.route} ` : ''}
        {row.destination}
      </Text>
      <Text style={[styles.text, styles.times]}>
        {row.departures.map((d, i) => (
          <Text key={i} style={!d.realtime && styles.scheduled}>
            {i > 0 && ', '}
            {minutesUntil(d.time, now)}
          </Text>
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

const colors = {
  background: '#002B36',
  divider: '#0B4250',
  orange: '#FA8205',
  violet: '#9CA0EC', // the old solarized violet, lightened to be readable
  gray: '#93A1A1',
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 32 },
  text: { fontFamily: 'RobotoMono', color: colors.violet, fontSize: 17 },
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
  scheduled: { color: colors.gray },
  empty: { color: colors.gray, fontSize: 15 },
  footer: { color: colors.orange, fontSize: 13, textAlign: 'center', padding: 8 },
});
