import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { BlurTargetView } from 'expo-blur';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeTime } from '../core/age.ts';
import { availableModes, stepSelected, toggleHidden, toggleSelected, toggleTimetable, type Choice } from '../core/choice.ts';
import { chooseTimes, minutesUntil, toRows, upcoming, type Row } from '../core/departures.ts';
import type { Place } from '../core/geocode.ts';
import type { NearbyMode } from '../core/nearby.ts';
import { MODES, type Mode } from '../core/types.ts';
import { AddressForm } from './AddressForm';
import { Bar } from './Bar';
import { PRIVACY_URL, SERVER_URL, SUPPORT_URL, TERMS_URL, TRANSITLAND_TERMS_URL } from './config';
import { KeyForm } from './KeyForm';
import { ModeIcon } from './ModeIcon';
import { Poppies } from './Poppies';
import { colors, text } from './theme';
import { useApiKey } from './useApiKey';
import { useChoice } from './useChoice';
import { useNearby } from './useNearby';
import { usePlace } from './usePlace';
import { useScrolledDown } from './useScrolledDown';
import { useSwipe } from './useSwipe';
import { useWidget } from './widget';

const MODE_LABELS: Record<Mode, string> = {
  lightRail: 'Light rail',
  subway: 'Subway',
  train: 'Train',
  bus: 'Bus',
};

// For the selected mode. Each stop costs about 2 requests, so they load a few at a time.
const STOPS_AT_A_TIME = 4;
const MAX_STOPS = 6; // the most that the server gives
const WEB = Platform.OS === 'web';
const OLD_MS = 5 * 60_000;
// Such as J or 14R, which stay as on signs, unlike names such as Local. The widget has the same, in Nearby.swift.
const LINE_CODE = /^[^a-z]{1,4}$/;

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
  if (!ready) return <View style={styles.screen} />;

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
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <KeyForm onSave={saveApiKey} onDemo={() => setDemo(true)} />
          </ScrollView>
        </SafeAreaView>
      )}
    </SafeAreaProvider>
  );
}

interface DeparturesProps {
  apiKey: string;
  demo: boolean;
  place: Place | null;
  choice: Choice;
  onChangeChoice: (choice: Choice) => void;
  onChangePlace: (place: Place | null) => void;
  onChangeKey: () => void;
}

function Departures(props: DeparturesProps) {
  const { apiKey, demo, place, choice, onChangeChoice, onChangePlace, onChangeKey } = props;
  const { selected } = choice;
  const [more, setMore] = useState<{ mode: Mode; stops: number }>();
  const stops = more && more.mode === selected ? more.stops : STOPS_AT_A_TIME;
  const { nearby, complete, updatedAt, error, locationFailed, loading, now, refresh } = useNearby(
    apiKey,
    demo,
    place,
    selected ? [selected] : availableModes(choice),
    selected ? stops : 1,
  );
  const mayHaveMore = selected && complete && nearby?.length === stops && stops < MAX_STOPS;
  const noTimes = nearby?.every((n) => toRows(chooseTimes(n.departures, choice.timetable), now).length === 0);
  const [enteringAddress, setEnteringAddress] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const showForm = !demo && (enteringAddress || locationFailed);
  // The content scrolls behind the bar, so it needs room there.
  const insets = useSafeAreaInsets();
  const [content, setContent] = useState<ComponentRef<typeof View> | null>(null);
  const [topBar, setTopBar] = useState(insets.top + 60);
  const [bottomBar, setBottomBar] = useState(insets.bottom + 42);
  const { scrolledDown, onScroll, reset } = useScrolledDown();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const justOpened = useRef(false); // the info, which is at the end and may be out of sight
  const toggleInfo = () => {
    justOpened.current = !showInfo;
    setShowInfo(!showInfo);
  };
  const toggleAddress = () => {
    setEnteringAddress(!enteringAddress);
    if (!enteringAddress) scrollTo(scroller.current, 'top'); // where the form is
  };
  const changePlace = (next: Place | null) => {
    setEnteringAddress(false);
    setShowInfo(false);
    onChangePlace(next);
  };
  const select = (next: Choice) => {
    setMore(undefined);
    onChangeChoice(next);
    reset();
    if (WEB) window.scrollTo(0, 0);
  };
  const swipe = useSwipe({
    target: (step) => {
      const next = stepSelected(choice, step);
      return next && (() => select(next));
    },
    enabled: !showForm, // which would lose what was typed
  });
  // In the app the footer floats, and hides while scrolling down. On the website it follows the
  // content instead, so that nothing covers what shows behind Safari's bar.
  const footerRow = (
    <View style={styles.footerRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Information and settings"
        aria-expanded={showInfo}
        onPress={toggleInfo}
        hitSlop={10}
      >
        <MaterialCommunityIcons
          name={showInfo ? 'close-circle' : 'information'}
          size={26}
          color={colors.orange}
        />
      </Pressable>
      {demo && <Text style={[text, styles.footerText]}>Made-up times, not real departures</Text>}
      {!demo && updatedAt !== undefined && (
        <Text style={[text, styles.footerText]}>Last updated {describeTime(updatedAt, now)}</Text>
      )}
    </View>
  );
  const info = showInfo && (
    <>
      <Switches choice={choice} onChange={onChangeChoice} />
      {!demo && place && (
        <Text style={[text, styles.footerText]}>Near {place.label}</Text>
      )}
      {!demo && (
        <View style={styles.footerLinks}>
          {!locationFailed && (
            <FooterLink
              label={enteringAddress ? 'Cancel' : place ? 'Change address' : 'Enter an address'}
              onPress={toggleAddress}
            />
          )}
          {place && <FooterLink label="Use my location" onPress={() => changePlace(null)} />}
        </View>
      )}
      {choice.timetable && (
        <Text style={[text, styles.footerText]}>
          <Text style={styles.scheduled}>Red underlined times</Text> are from the timetable, not live
        </Text>
      )}
      {(demo || !SERVER_URL) && (
        <FooterLink label={demo ? 'Use real times' : 'Change API key'} onPress={onChangeKey} />
      )}
      <View style={styles.footerLinks}>
        <FooterLink label="Data from Transitland" url={TRANSITLAND_TERMS_URL} />
        <FooterLink label="Privacy" url={PRIVACY_URL} />
        <FooterLink label="Support" url={SUPPORT_URL} />
        {WEB && <FooterLink label="Terms" url={TERMS_URL} />}
      </View>
    </>
  );
  return (
    <View style={styles.screen}>
      <Bar edge="top" behind={content} onHeight={setTopBar} style={styles.modeButtons}>
        <ModeButtons
          choice={choice}
          onPress={(mode) => select(toggleSelected(choice, mode))}
        />
      </Bar>
      <BlurTargetView ref={setContent} style={[styles.screen, WEB_CLIP]}>
        <Animated.View {...swipe.panHandlers} style={[styles.page, WEB_SWIPE, swipe.style]}>
          <ScrollView
            ref={scroller}
            key={selected ?? 'all'} // starts at the top
            contentContainerStyle={{
              flexGrow: 1,
              paddingTop: topBar,
              paddingBottom: WEB ? insets.bottom : bottomBar,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            }}
            style={WEB_SCROLL}
            onScroll={WEB ? undefined : onScroll}
            scrollEventThrottle={16}
            onContentSizeChange={() => {
              if (WEB && justOpened.current) scrollTo(scroller.current, 'end');
              justOpened.current = false;
            }}
            automaticallyAdjustsScrollIndicatorInsets={false}
            scrollIndicatorInsets={{ top: topBar, bottom: bottomBar }}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={loading && complete}
                onRefresh={refresh}
                tintColor={colors.orange}
                progressViewOffset={topBar}
              />
            }
          >
            <View style={styles.content}>
              {error && <Text style={[text, styles.error]}>{error}</Text>}
              {!demo && nearby && updatedAt !== undefined && now - updatedAt >= OLD_MS && (
                <Text style={[text, styles.error]}>These times are from {describeTime(updatedAt, now)}</Text>
              )}
              {showForm && <AddressForm onChoose={changePlace} />}
              {!nearby && !error && !showForm && <ActivityIndicator color={colors.orange} style={styles.spinner} />}
              {noTimes && !loading && !showForm && <Poppies />}
              {nearby?.map((n) => (
                <StopSection
                  key={`${n.mode} ${n.stop?.stopIds[0]}`}
                  nearby={n}
                  now={now}
                  loading={loading}
                  showIcon={!selected}
                  timetable={choice.timetable}
                />
              ))}
              {nearby && !complete && loading && <ActivityIndicator color={colors.orange} />}
              {mayHaveMore && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMore({ mode: selected, stops: Math.min(stops + STOPS_AT_A_TIME, MAX_STOPS) })}
                  style={styles.moreStops}
                >
                  <Text style={[text, styles.moreStopsText]}>More stops</Text>
                </Pressable>
              )}
            </View>
            {WEB && (
              <View style={styles.footer}>
                {footerRow}
                {info}
              </View>
            )}
          </ScrollView>
        </Animated.View>
      </BlurTargetView>
      {!WEB && (
        <Bar
          edge="bottom"
          behind={content}
          onHeight={setBottomBar}
          hidden={scrolledDown && !showInfo}
          style={styles.footer}
        >
          {info}
          {footerRow}
        </Bar>
      )}
    </View>
  );
}

/** On the web the page scrolls instead of the view (see Bar.tsx). */
function scrollTo(view: ComponentRef<typeof ScrollView> | null, where: 'top' | 'end') {
  if (WEB) {
    window.scrollTo({ top: where === 'top' ? 0 : document.documentElement.scrollHeight, behavior: 'smooth' });
  } else if (where === 'top') view?.scrollTo({ y: 0 });
  else view?.scrollToEnd();
}

/** Pressing one shows only that mode, and pressing it again shows all of them. */
function ModeButtons({ choice, onPress }: { choice: Choice; onPress: (mode: Mode) => void }) {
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
function Switches({ choice, onChange }: { choice: Choice; onChange: (choice: Choice) => void }) {
  const available = availableModes(choice);
  return (
    <View style={styles.switches}>
      {MODES.map((mode) => {
        const on = available.includes(mode);
        return (
          <View key={mode} style={styles.switchRow}>
            <ModeIcon mode={mode} size={24} color={colors.violet} />
            <Text style={[text, styles.switchLabel]}>{MODE_LABELS[mode]}</Text>
            <Switch
              accessibilityLabel={`Show ${MODE_LABELS[mode].toLowerCase()}`}
              value={on}
              disabled={on && available.length === 1}
              onValueChange={() => onChange(toggleHidden(choice, mode))}
              trackColor={{ true: colors.orange, false: colors.divider }}
              thumbColor="#FFFFFF"
              {...WEB_SWITCH}
            />
          </View>
        );
      })}
      <View style={styles.switchRow}>
        <MaterialCommunityIcons name="clock" size={24} color={colors.violet} />
        <Text style={[text, styles.switchLabel]}>Scheduled times only</Text>
        <Switch
          accessibilityLabel="Show scheduled times only"
          value={choice.timetable ?? false}
          onValueChange={() => onChange(toggleTimetable(choice))}
          trackColor={{ true: colors.orange, false: colors.divider }}
          thumbColor="#FFFFFF"
          {...WEB_SWITCH}
        />
      </View>
    </View>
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

interface StopSectionProps {
  nearby: NearbyMode & { pending?: boolean };
  now: number;
  loading: boolean;
  showIcon: boolean;
  timetable?: boolean;
}

function StopSection({ nearby, now, loading, showIcon, timetable }: StopSectionProps) {
  const { mode, stop, departures, error, pending } = nearby;
  const label = MODE_LABELS[mode];
  const rows = toRows(chooseTimes(departures, timetable), now);
  const onlyScheduled = !timetable && upcoming(departures, now).length > 0;
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        {showIcon && <ModeIcon mode={mode} label={label} />}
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

// On the web the knob is teal without this. Phones ignore it.
const WEB_SWITCH: object = { activeThumbColor: '#FFFFFF' };

// The page scrolls instead (see Bar.tsx).
const WEB_SCROLL: object | undefined = WEB ? { overflow: 'visible' } : undefined;

// Else the page could scroll sideways during a swipe.
const WEB_CLIP: object | undefined = WEB ? { overflowX: 'clip' } : undefined;

// Leaves sideways swipes to useSwipe.ts, and the rest to the browser.
const WEB_SWIPE: object | undefined = WEB ? { touchAction: 'pan-y pinch-zoom' } : undefined;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  page: { flex: 1 },
  content: { flexGrow: 1, padding: 20, gap: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  modeButtons: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  modeButton: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.button,
  },
  modeButtonSelected: { backgroundColor: colors.orange },
  modeButtonOff: { opacity: 0.55 },
  moreStops: {
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.button,
  },
  moreStopsText: { color: colors.orange },
  switches: { width: '100%', maxWidth: 290 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switchLabel: { flex: 1, fontSize: 15 },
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
  lineCode: { textTransform: 'none' },
  times: { textAlign: 'right' },
  scheduled: { color: colors.red, textDecorationLine: 'underline' },
  empty: { color: colors.gray, fontSize: 15 },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: WEB ? 12 : 8,
    gap: 6,
    alignItems: 'center',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 16, rowGap: 10 },
  footerText: { color: colors.orange, fontSize: 13, textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
