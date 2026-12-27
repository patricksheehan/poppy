/**
 * Address of the server in worker/, which holds the Transitland key. It is public.
 * When empty, the app asks each person for their own key.
 */
export const SERVER_URL: string = 
  process.env.EXPO_PUBLIC_SERVER_URL ?? 'https://poppy-api.sheehanpj15-github.workers.dev';
