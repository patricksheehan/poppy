import { StyleSheet, Text, View } from 'react-native';
import { availableModes, type Choice } from '../core/choice.ts';
import type { Place } from '../core/geocode.ts';
import { PRIVACY_URL, SERVER_URL, SUPPORT_URL, TERMS_URL, TRANSITLAND_TERMS_URL } from './config';
import { TextLink } from './controls';
import { Switches } from './ModeControls';
import { WEB } from './platform';
import { footerText, scheduled } from './theme';

interface InfoProps {
  demo: boolean;
  place: Place | null;
  choice: Choice;
  /** Undefined when the address form is shown anyway. */
  onToggleAddress?: () => void;
  enteringAddress: boolean;
  onChangeChoice: (choice: Choice) => void;
  onUseLocation: () => void;
  onChangeKey: () => void;
}

/** The settings and links behind the info icon. */
export function Info(props: InfoProps) {
  const { demo, place, choice, onToggleAddress, enteringAddress, onChangeChoice, onUseLocation, onChangeKey } = props;
  return (
    <>
      <Switches choice={choice} onChange={onChangeChoice} />
      {!demo && place && <Text style={footerText}>Near {place.label}</Text>}
      {!demo && (
        <View style={styles.links}>
          {onToggleAddress && (
            <TextLink
              small
              label={enteringAddress ? 'Cancel' : place ? 'Change address' : 'Enter an address'}
              onPress={onToggleAddress}
            />
          )}
          {place && <TextLink small label="Use my location" onPress={onUseLocation} />}
        </View>
      )}
      {(choice.timetable || availableModes(choice).includes('ferry')) && (
        <Text style={footerText}>
          <Text style={scheduled}>Red underlined times</Text> are from the timetable, not live
        </Text>
      )}
      {(demo || !SERVER_URL) && (
        <TextLink small label={demo ? 'Use real times' : 'Change API key'} onPress={onChangeKey} />
      )}
      <View style={styles.links}>
        <TextLink small label="Data from Transitland" url={TRANSITLAND_TERMS_URL} />
        <TextLink small label="Privacy" url={PRIVACY_URL} />
        <TextLink small label="Support" url={SUPPORT_URL} />
        {WEB && <TextLink small label="Terms" url={TERMS_URL} />}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 16, rowGap: 10 },
});
