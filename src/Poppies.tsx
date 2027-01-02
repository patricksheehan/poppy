import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { WEB } from './platform';
import { colors, text } from './theme';

/** Like those in the icon. The iOS widget has its own, in targets/widget/PoppyArt.swift. */
const ART = String.raw`
          0  .@@. .@.    0
    .@@.  |  @@@@.@@@    0
  .@@@@'  /  '@@%:%@'    | .@@.
   '@@'  |     '@@@'     / '@@@@.
    \    |       /      |    '@@'
     \   /      /    .@.@.     /
.@     \|      /     @@@@@    /   0
@@@     X     |      '@@@'  /     /
'@'    |  \   /       |/   /    /
 \     |   \ /       //  /     /
   \   /    X     /  |  /    /
     \|    /  \ /    //     /
      ||  |  | |    ||    |
`.slice(1, -1);

const STEMS = /[|/\\X0]/g; // and buds
const PETALS = /[^|/\\X0\s]/g;

const LINE = 16;
const ART_HEIGHT = ART.split('\n').length * LINE;
const FIELD_WIDTH = 1100; // from here on, public/field.js draws poppies behind the website

/** Fills the space that is left below the content, with poppies at its bottom if they fit. */
export function Poppies({ hidden }: { hidden: boolean }) {
  const [space, setSpace] = useState(0);
  const { width } = useWindowDimensions();
  const show = !hidden && space >= ART_HEIGHT && !(WEB && width >= FIELD_WIDTH);
  return (
    <View style={styles.space} onLayout={(e) => setSpace(e.nativeEvent.layout.height)} aria-hidden>
      {show && (
        <View style={styles.poppies}>
          <Text style={[text, styles.art]} allowFontScaling={false}>
            {ART.replace(STEMS, ' ')}
          </Text>
          {/* On top, in the other color. */}
          <Text style={[text, styles.art, styles.stems]} allowFontScaling={false}>
            {ART.replace(PETALS, ' ')}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  space: { flexGrow: 1 },
  // Takes no room itself, so that it never makes the page longer.
  poppies: { position: 'absolute', bottom: 0, alignSelf: 'center' },
  art: { color: colors.orange, fontSize: 13, lineHeight: LINE, textTransform: 'none' },
  stems: { color: colors.green, position: 'absolute', top: 0, left: 0 },
});
