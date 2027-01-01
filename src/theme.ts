export const colors = {
  background: '#002B36',
  divider: '#0B4250',
  button: '#FA82052E', // orange, see-through
  orange: '#FA8205',
  green: '#4DB012', // as in the icon
  violet: '#9CA0EC', // the old solarized violet, lightened to be readable
  text: '#C3C6F7', // violet, lighter still, to stand out from the colors of lines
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
