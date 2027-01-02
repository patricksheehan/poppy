import { WEB } from './platform';

export const colors = {
  background: '#002B36',
  divider: '#0B4250',
  button: '#FA82052E', // orange, see-through
  orange: '#FA8205',
  green: '#4DB012', // as in the icon
  violet: '#9CA0EC', // light enough to be readable
  text: '#C3C6F7', // lighter than violet, to stand out from the colors of lines
  red: '#FF8C8C',
  gray: '#A9B5B5',
  bar: '#002B3659', // the background, see-through
  barIos: '#00314159', // a little lighter, because Apple's blur darkens: together they match the background
};

// All text is lowercase, except the codes of lines, what people type, and the body of the pages in public/.
export const text = {
  fontFamily: 'RobotoMono',
  color: colors.text,
  fontSize: 17,
  textTransform: 'lowercase',
} as const;

/** Keeps content in the middle of a wide screen. public/style.css has the same. */
export const column = { width: '100%', maxWidth: 640, alignSelf: 'center' } as const;

/** Times from the timetable. */
export const scheduled = { color: colors.red, textDecorationLine: 'underline' } as const;

/** A rounded button, as wide as its surroundings. */
export const pill = {
  height: 44,
  borderRadius: 22,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: colors.button,
} as const;

/** Fills the screen. On the website the page has the background, with the poppies of public/field.js on it. */
export const screen = { flex: 1, backgroundColor: WEB ? undefined : colors.background } as const;

export const footerText = { ...text, color: colors.orange, fontSize: 13, textAlign: 'center' } as const;
