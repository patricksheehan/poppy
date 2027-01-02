// SFMTA's data feed gives some rail stops names that riders never see: the N's
// "Sunset Tunnel East Portal" is the inbound side of Duboce & Noe. These are the
// names SFMTA uses on its website (sfmta.com/N and the other line pages), minus
// notes in brackets, for the rail stops where the two differ.
const MUNI: Record<string, string> = {
  '19th ave & holloway/sf state': '19th Ave & Holloway Ave',
  '19th ave & winston/stonestown': '19th Ave & Winston Dr',
  '4th & brannan southbound': '4th St & Brannan St',
  'bayshore blvd & areta ave': 'Bayshore Blvd & Arleta/Blanken',
  'bayshore blvd & blanken ave': 'Bayshore Blvd & Arleta/Blanken',
  'duboce st/noe st/duboce park': 'Duboce Ave & Noe St',
  'forest hill station outbound': 'Forest Hill Station',
  'fourth street & brannan northbound': '4th St & Brannan St',
  'judah/la playa/ocean beach': 'Judah St & La Playa St',
  'metro castro station/downtown': 'Castro Station',
  'metro castro station/outbound': 'Castro Station',
  'metro church station/downtown': 'Church Station',
  'metro church station/outbound': 'Church Station',
  'metro civic center station/downtn': 'Civic Center Station',
  'metro civic center station/outbd': 'Civic Center Station',
  'metro embarcadero station': 'Embarcadero Station',
  'metro forest hill station/downtown': 'Forest Hill Station',
  'metro montgomery station/downtown': 'Montgomery Station',
  'metro montgomery station/outbound': 'Montgomery Station',
  'metro powell station/downtown': 'Powell Station',
  'metro powell station/outbound': 'Powell Station',
  'metro van ness station': 'Van Ness Station',
  'san jose ave & niagra ave': 'San Jose Ave & Niagara Ave',
  'sunset tunnel east portal': 'Duboce Ave & Noe St',
  'third street & 20th st': '3rd St & 20th St',
  'third street & 23rd st': '3rd St & 23rd St',
  'third street & carroll ave': '3rd St & Carroll Ave',
  'third street & evans ave': '3rd St & Evans Ave',
  'third street & le conte ave': '3rd St & Le Conte Ave',
  'third street & marin st': '3rd St & Marin St',
  'third street & mission rock st': '3rd St & Mission Rock St',
  'third street & williams ave': '3rd St & Williams Ave',
  'third street/gilman/paul': '3rd St & Gilman/Paul',
  'third street/hudson/innes': '3rd St & Hudson/Innes',
  'third street/kirkwood/la salle': '3rd St & Kirkwood/La Salle',
  'third street/oakdale/palou': '3rd St & Oakdale/Palou',
  'third street/revere/shafter': '3rd St & Revere/Shafter',
  'ucsf / chase center (16th st)': 'UCSF/Chase Center',
  'ucsf / chase center (16th street)': 'UCSF/Chase Center',
  'ucsf medical center (mariposa)': 'UCSF Medical Center',
  'union square/market st station northbound': 'Union Square/Market Street Station',
  'union square/market st station southbound': 'Union Square/Market Street Station',
  'van ness station outbound': 'Van Ness Station',
  'wawona/46th ave /sf zoo': 'Wawona St & 46th Ave',
  'west portal/sloat/st francis circle': 'West Portal Ave & Sloat Blvd',
  'yerba buena/moscone station northbound': 'Yerba Buena/Moscone Station',
  'yerba buena/moscone station southbound': 'Yerba Buena/Moscone Station',
};

// Stations that Muni shares with BART, which the regional feed names for BART alone.
const SHARED: Record<string, string> = {
  'civic center bart': 'Civic Center Station',
  'embarcadero bart': 'Embarcadero Station',
  'montgomery bart': 'Montgomery Station',
  powell: 'Powell Station',
};

// Ferry terminals that several agencies use, each with its own name, or with notes in it.
const FERRY: Record<string, string> = {
  'angel island-no service to tiburon': 'Angel Island',
  'ayala cove pier - angel island': 'Angel Island',
  'san francisco': 'San Francisco Ferry Terminal',
  'tiburon-no service to angel island': 'Tiburon Ferry Terminal',
};

/** Transitland's id for the feed that covers every Bay Area agency. */
export const BAY_AREA_FEED = 'f-sf~bay~area~rg';

/** The name that riders know a stop by. */
export function riderName(name: string, feed: string): string {
  if (feed !== BAY_AREA_FEED) return name;
  // The regional feed changes some capitals ("Sf Zoo").
  const key = name.toLowerCase().replace(/\s+/g, ' ').trim();
  return MUNI[key] ?? SHARED[key] ?? FERRY[key] ?? name;
}
