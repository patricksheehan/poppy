/**
 * Address of the server in worker/, which holds the Transitland key. It is public.
 * When empty, the app asks each person for their own key.
 */
export const SERVER_URL: string =
  process.env.EXPO_PUBLIC_SERVER_URL ?? 'https://poppy-api.poppy-transit.workers.dev';

/** The page is public/privacy.html, published with the website. */
export const PRIVACY_URL = 'https://poppytransit.app/privacy.html';
/** Terms and data sources: public/terms.html. */
export const TERMS_URL = 'https://poppytransit.app/terms.html';
/** How to get help: public/support.html. Apple requires a way to reach the developer from the app. */
export const SUPPORT_URL = 'https://poppytransit.app/support.html';
/** Transitland's terms ask for a visible credit that links here. */
export const TRANSITLAND_TERMS_URL = 'https://www.transit.land/terms';
