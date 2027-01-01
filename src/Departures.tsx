import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { BlurTargetView } from 'expo-blur';
import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeTime } from '../core/age.ts';
import { availableModes, stepSelected, toggleSelected, type Choice } from '../core/choice.ts';
import { chooseTimes, toRows } from '../core/departures.ts';
import type { Place } from '../core/geocode.ts';
import type { Mode } from '../core/types.ts';
import { AddressForm } from './AddressForm';
import { Bar } from './Bar';
import { Info } from './Info';
import { ModeButtons } from './ModeControls';
import { WEB } from './platform';
import { Poppies } from './Poppies';
import { StopSection } from './StopSection';
import { colors, column, footerText, pill, text } from './theme';
import { useNearby } from './useNearby';
import { useScrolledDown } from './useScrolledDown';
import { useSwipe } from './useSwipe';

// For the selected mode. Each stop costs about 2 requests, so they load a few at a time.
const STOPS_AT_A_TIME = 4;
const MAX_STOPS = 6; // the most that the server gives
const OLD_MS = 5 * 60_000;
const INFO_ICON = 26;
const FOOTER_GAP = 8;

interface DeparturesProps {
  apiKey: string;
  demo: boolean;
  place: Place | null;
  choice: Choice;
  onChangeChoice: (choice: Choice) => void;
  onChangePlace: (place: Place | null) => void;
  onChangeKey: () => void;
}

export function Departures(props: DeparturesProps) {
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
  // The info opens above its icon. On the website that moves the icon down the page, so the page
  // scrolls along, to keep the icon under the finger for closing it again.
  const infoIcon = useRef<ComponentRef<typeof View>>(null);
  const iconTop = useRef<number>(undefined); // before the press
  const toggleInfo = () => {
    if (WEB) iconTop.current = topInWindow(infoIcon.current);
    setShowInfo(!showInfo);
  };
  useLayoutEffect(() => {
    if (iconTop.current === undefined) return;
    window.scrollBy(0, topInWindow(infoIcon.current) - iconTop.current);
    iconTop.current = undefined;
  }, [showInfo]);
  const toggleAddress = () => {
    setEnteringAddress(!enteringAddress);
    if (!enteringAddress) scrollToTop(scroller.current); // where the form is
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
        ref={infoIcon}
        accessibilityRole="button"
        accessibilityLabel="Information and settings"
        aria-expanded={showInfo}
        onPress={toggleInfo}
        hitSlop={10}
      >
        <MaterialCommunityIcons
          name={showInfo ? 'close-circle' : 'information'}
          size={INFO_ICON}
          color={colors.orange}
        />
      </Pressable>
      {demo && <Text style={[footerText, styles.footerNote]}>Made-up times, not real departures</Text>}
      {!demo && updatedAt !== undefined && (
        <Text style={[footerText, styles.footerNote]}>Last updated {describeTime(updatedAt, now)}</Text>
      )}
    </View>
  );
  const info = showInfo && (
    <Info
      demo={demo}
      place={place}
      choice={choice}
      onToggleAddress={locationFailed ? undefined : toggleAddress}
      enteringAddress={enteringAddress}
      onChangeChoice={onChangeChoice}
      onUseLocation={() => changePlace(null)}
      onChangeKey={onChangeKey}
    />
  );
  return (
    <View style={styles.screen}>
      <Bar edge="top" behind={content} onHeight={setTopBar} style={styles.modeButtons}>
        <ModeButtons choice={choice} onPress={(mode) => select(toggleSelected(choice, mode))} />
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
                {info}
                {footerRow}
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
function scrollToTop(view: ComponentRef<typeof ScrollView> | null) {
  if (WEB) window.scrollTo({ top: 0, behavior: 'smooth' });
  else view?.scrollTo({ y: 0 });
}

/** Only for the web, where a view is an element of the page. */
function topInWindow(view: ComponentRef<typeof View> | null): number {
  return (view as unknown as Element | null)?.getBoundingClientRect().top ?? 0;
}

// The page scrolls instead (see Bar.tsx).
const WEB_SCROLL: object | undefined = WEB ? { overflow: 'visible' } : undefined;

// Else the page could scroll sideways during a swipe.
const WEB_CLIP: object | undefined = WEB ? { overflowX: 'clip' } : undefined;

// Leaves sideways swipes to useSwipe.ts, and the rest to the browser.
const WEB_SWIPE: object | undefined = WEB ? { touchAction: 'pan-y pinch-zoom' } : undefined;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  page: { flex: 1 },
  content: { ...column, flexGrow: 1, padding: 20, gap: 32 },
  modeButtons: { ...column, flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  moreStops: pill,
  moreStopsText: { color: colors.orange },
  error: { color: colors.orange },
  spinner: { marginTop: 80 },
  footer: { ...column, paddingHorizontal: 20, paddingVertical: WEB ? 12 : 8, gap: 6, alignItems: 'center' },
  // The icon is at the edge, so that it stays in place when the text changes.
  footerRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: FOOTER_GAP },
  footerNote: { flex: 1, paddingRight: INFO_ICON + FOOTER_GAP }, // centers it on the screen
});
