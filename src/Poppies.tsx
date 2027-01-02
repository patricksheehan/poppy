import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { WEB } from './platform';
import { COLUMNS, drawPoppies, MIN_ROWS } from './poppyArt';
import { colors, column, text } from './theme';

const STEMS = /[|/\\X0]/g; // and buds
const PETALS = /[^|/\\X0\s]/g;

const CHAR_WIDTH = 0.601; // of RobotoMono, for a font size of 1
const LINE = 16 / 13; // the same for its lines
const MIN_FONT = 13;
const MARGIN = 10; // at each side
const FIELD_WIDTH = 1100; // from here on, public/field.js draws poppies behind the website

/** Fills the space that is left below the content, with poppies as large as fits. */
export function Poppies({ hidden }: { hidden: boolean }) {
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const { width } = useWindowDimensions();
  const fontSize = Math.floor(
    Math.min(space.height / (MIN_ROWS * LINE), (space.width - 2 * MARGIN) / (COLUMNS * CHAR_WIDTH)),
  );
  const lineHeight = Math.floor(fontSize * LINE);
  const size = { fontSize, lineHeight };
  const show = !hidden && fontSize >= MIN_FONT && !(WEB && width >= FIELD_WIDTH);
  // The width limits their size, so longer stems fill the rest of the height.
  const art = show ? drawPoppies(Math.floor(space.height / lineHeight)) : '';
  return (
    <View style={styles.space} onLayout={(e) => setSpace(e.nativeEvent.layout)} aria-hidden>
      {show && (
        <View style={styles.poppies}>
          <Text style={[text, styles.art, size]} allowFontScaling={false}>
            {art.replace(STEMS, ' ')}
          </Text>
          {/* On top, in the other color. */}
          <Text style={[text, styles.art, size, styles.stems]} allowFontScaling={false}>
            {art.replace(PETALS, ' ')}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  space: { ...column, flexGrow: 1 },
  // Takes no room itself, so that it never makes the page longer.
  poppies: { position: 'absolute', bottom: 0, alignSelf: 'center' },
  art: { color: colors.orange, textTransform: 'none' },
  stems: { color: colors.green, position: 'absolute', top: 0, left: 0 },
});
