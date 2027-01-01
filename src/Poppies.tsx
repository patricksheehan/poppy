import { StyleSheet, Text, View } from 'react-native';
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

/** Shown when there are no times. */
export function Poppies() {
  return (
    <View style={styles.poppies} aria-hidden>
      <Text style={[text, styles.art]} allowFontScaling={false}>
        {ART.replace(STEMS, ' ')}
      </Text>
      {/* On top, in the other color. */}
      <Text style={[text, styles.art, styles.stems]} allowFontScaling={false}>
        {ART.replace(PETALS, ' ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  poppies: { alignSelf: 'center' },
  art: { color: colors.orange, fontSize: 13, lineHeight: 16, textTransform: 'none' },
  stems: { color: colors.green, position: 'absolute', top: 0, left: 0 },
});
