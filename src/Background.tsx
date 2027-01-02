import { StyleSheet, View } from 'react-native';
import { WEB } from './platform';
import { colors } from './theme';

/** Fills its surroundings, and stays in place while the content scrolls. On the web, public/index.html draws it. */
export function Background() {
  return WEB ? null : <View style={[StyleSheet.absoluteFill, styles.gradient]} />;
}

const styles = StyleSheet.create({
  gradient: {
    backgroundColor: colors.backgroundBottom,
    backgroundImage: `linear-gradient(${colors.backgroundTop}, ${colors.backgroundBottom})`,
  },
});
