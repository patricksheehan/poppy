import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { chooseTimes, minutesUntil, toRows, upcoming, type Row } from '../core/departures.ts';
import type { NearbyMode } from '../core/nearby.ts';
import { MODE_LABELS, ModeIcon } from './ModeIcon';
import { colors, scheduled, text } from './theme';

// Such as J or 14R, which stay as on signs, unlike names such as Local. The widget has the same, in Nearby.swift.
const LINE_CODE = /^[^a-z]{1,4}$/;

interface StopSectionProps {
  nearby: NearbyMode & { pending?: boolean };
  now: number;
  loading: boolean;
  showIcon: boolean;
  timetable?: boolean;
}

export function StopSection({ nearby, now, loading, showIcon, timetable }: StopSectionProps) {
  const { mode, stop, departures, error, pending } = nearby;
  const label = MODE_LABELS[mode];
  const rows = toRows(chooseTimes(departures, timetable), now);
  const onlyScheduled = !timetable && upcoming(departures, now).length > 0;
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        {showIcon && <ModeIcon mode={mode} label={label} size={24} />}
        <Text style={[text, styles.stopName]} numberOfLines={1} accessibilityRole="header">
          {stop?.name ?? label}
        </Text>
        {stop && (
          <Text
            style={[text, styles.distance]}
            accessibilityLabel={`${miles(stop.distanceMeters)} miles away`}
          >
            {miles(stop.distanceMeters)} mi
          </Text>
        )}
      </View>
      {rows.map((row) => (
        <DepartureRow key={row.key} row={row} now={now} />
      ))}
      {/* The iOS widget says the same, in targets/widget/Nearby.swift. */}
      {rows.length === 0 && (
        <Text style={[text, styles.empty]}>
          {pending
            ? loading ? 'Loading times…' : 'No times yet'
            : onlyScheduled
              ? 'No live times now. For scheduled times, tap the info icon.'
              : error ?? (stop ? 'No departures in the next 2 hours' : 'None nearby')}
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
        {row.route && <Text style={LINE_CODE.test(row.route) && styles.lineCode}>{row.route} </Text>}
        {row.destination}
      </Text>
      <Text style={[text, styles.times]}>
        {row.departures.map((d, i) => (
          <Fragment key={i}>
            {i > 0 && ', '}
            <Text style={!d.realtime && scheduled}>{minutesUntil(d.time, now)}</Text>
          </Fragment>
        ))}
      </Text>
    </View>
  );
}

function miles(meters: number): string {
  return (meters / 1609.34).toFixed(1);
}

const styles = StyleSheet.create({
  section: { gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stopName: { flex: 1, color: colors.orange },
  distance: { color: colors.orange, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  swatch: { width: 5, alignSelf: 'stretch', borderRadius: 2 },
  destination: { flex: 1 },
  lineCode: { textTransform: 'none' },
  times: { textAlign: 'right' },
  empty: { color: colors.gray, fontSize: 15 },
});
