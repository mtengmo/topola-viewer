import {Coords} from './place_events';

/**
 * Kind of a place in the countries with detailed data: town, small town,
 * parish, village, farm or region. Undefined in the other countries, which only
 * have towns.
 */
export type PlaceKind = 'c' | 's' | 'p' | 't' | 'f' | 'r';

export interface PlaceEntry extends Coords {
  name: string;
  country: string;
  kind?: PlaceKind;
  /** County code; for a region all counties it is in, the main ones first. */
  counties?: string[];
}

export interface PlaceIndex {
  /** Entries by folded (lower case, no diacritics) name. */
  names: Map<string, PlaceEntry[]>;
  /** Entries of the detailed countries by name in simplified spelling. */
  oldNames: Map<string, PlaceEntry[]>;
  /** Country code by folded country name. */
  countryNames: Map<string, string>;
}

export interface Located extends Coords {
  source: 'manual' | 'gedcom' | 'list';
  matched: string;
  approximate: boolean;
  /** Set if there are several places with this name to choose from. */
  ambiguous?: true;
}

export interface Unresolved {
  unresolved: 'not_found' | 'country_only';
}

export type Resolution = Located | Unresolved;

export function isLocated(resolution: Resolution): resolution is Located {
  return !('unresolved' in resolution);
}

/** Maximum distance between a place and the more general one containing it. */
const MAX_DISTANCE_KM = 150;
/**
 * The same in countries with detailed data, where a village belongs to a
 * parish, and nearly every name also exists somewhere else.
 */
const MAX_DISTANCE_DETAILED_KM = 30;
/** Entries closer than this are the same place, e.g. a town and its parish. */
const SAME_PLACE_KM = 5;
/** The same for two entries of a parish, e.g. its centre and its church. */
const SAME_PARISH_KM = 15;

const COUNTRY_LANGUAGES = [
  'en',
  'sv',
  'de',
  'fi',
  'fr',
  'pl',
  'bg',
  'cs',
  'es',
  'hu',
  'it',
  'nl',
  'pt',
  'ru',
  'uk',
  'da',
  'nb',
];

const COUNTRY_ALIASES: [string, string][] = [
  ['USA', 'US'],
  ['U.S.A', 'US'],
  ['US', 'US'],
  ['United States of America', 'US'],
  ['Amerika', 'US'],
  ['Nordamerika', 'US'],
  ['UK', 'GB'],
  ['Great Britain', 'GB'],
  ['England', 'GB'],
  ['Scotland', 'GB'],
  ['Skottland', 'GB'],
  ['Wales', 'GB'],
  ['Northern Ireland', 'GB'],
  ['Holland', 'NL'],
];

/**
 * Names in other languages of places that are listed under another name:
 * [alias, name in the list, country].
 */
export const PLACE_ALIASES: [string, string, string][] = [
  ['Göteborg', 'Gothenburg', 'SE'],
  ['København', 'Copenhagen', 'DK'],
  ['Köpenhamn', 'Copenhagen', 'DK'],
  ['Aarhus', 'Århus', 'DK'],
  ['Kristiania', 'Oslo', 'NO'],
  ['Christiania', 'Oslo', 'NO'],
  ['Helsingfors', 'Helsinki', 'FI'],
  ['Åbo', 'Turku', 'FI'],
  ['Tammerfors', 'Tampere', 'FI'],
  ['Vasa', 'Vaasa', 'FI'],
  ['Tavastehus', 'Hämeenlinna', 'FI'],
  ['Björneborg', 'Pori', 'FI'],
  ['Uleåborg', 'Oulu', 'FI'],
  ['Borgå', 'Porvoo', 'FI'],
  ['Hangö', 'Hanko', 'FI'],
  ['Viborg', 'Vyborg', 'RU'],
  ['Reval', 'Tallinn', 'EE'],
  ['Wien', 'Vienna', 'AT'],
  ['München', 'Munich', 'DE'],
  ['Cologne', 'Köln', 'DE'],
  ['Nürnberg', 'Nuremberg', 'DE'],
  ['Praha', 'Prague', 'CZ'],
  ['Prag', 'Prague', 'CZ'],
  ['Warszawa', 'Warsaw', 'PL'],
  ['Roma', 'Rome', 'IT'],
  ['Rom', 'Rome', 'IT'],
  ['Venedig', 'Venice', 'IT'],
  ['Moskva', 'Moscow', 'RU'],
  ['Sankt Petersburg', 'Saint Petersburg', 'RU'],
  ['S:t Petersburg', 'Saint Petersburg', 'RU'],
  ['Bryssel', 'Brussels', 'BE'],
  ['Lissabon', 'Lisbon', 'PT'],
  // Farms in the detailed data are named after these.
  ['Copenhagen', 'Copenhagen', 'DK'],
  ['Oslo', 'Oslo', 'NO'],
  ['Helsinki', 'Helsinki', 'FI'],
  ['Berlin', 'Berlin', 'DE'],
  ['Hamburg', 'Hamburg', 'DE'],
  ['London', 'London', 'GB'],
  ['Paris', 'Paris', 'FR'],
  ['New York', 'New York City', 'US'],
  ['Chicago', 'Chicago', 'US'],
  ['Minneapolis', 'Minneapolis', 'US'],
];

const SPECIAL_LETTERS: {[letter: string]: string} = {
  ø: 'o',
  æ: 'ae',
  œ: 'oe',
  ł: 'l',
  đ: 'd',
  ß: 'ss',
};

function lower(name: string): string {
  return name.normalize('NFC').toLowerCase();
}

/** Lower case without diacritics. */
export function foldName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[øæœłđß]/g, (letter) => SPECIAL_LETTERS[letter]);
}

/**
 * Simplifies a folded name, so that spellings from before the reforms match
 * modern ones, e.g. Ulfsta - Ulvsta, Carlstad - Karlstad, Hvena - Vena.
 */
export function simplifySpelling(folded: string): string {
  return folded
    .replace(/[\s.'’-]/g, '')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/(?<=\p{L})f/gu, 'v')
    .replace(/hv/g, 'v')
    .replace(/vest/g, 'vast')
    .replace(/elv/g, 'alv')
    .replace(/q[uv]?/g, 'kv')
    .replace(/c(?!h)/g, 'k')
    .replace(/[dt]?t[h]?/g, 't')
    .replace(/ks/g, 'x')
    .replace(/z/g, 's')
    .replace(/(\p{L})\1+/gu, '$1');
}

function buildCountryNames(codes: Iterable<string>): Map<string, string> {
  const result = new Map<string, string>();
  const displayNames = COUNTRY_LANGUAGES.map(
    (language) => new Intl.DisplayNames([language], {type: 'region'}),
  );
  for (const code of codes) {
    for (const names of displayNames) {
      const name = names.of(code);
      if (name && name !== code) {
        result.set(foldName(name), code);
      }
    }
  }
  for (const [alias, code] of COUNTRY_ALIASES) {
    result.set(foldName(alias), code);
  }
  return result;
}

function addEntry(
  map: Map<string, PlaceEntry[]>,
  key: string,
  entry: PlaceEntry,
) {
  const bucket = map.get(key);
  if (bucket) {
    bucket.push(entry);
  } else {
    map.set(key, [entry]);
  }
}

/** Parses the contents of places.tsv (see scripts/build_places.mjs). */
export function buildPlaceIndex(tsv: string): PlaceIndex {
  const names = new Map<string, PlaceEntry[]>();
  const oldNames = new Map<string, PlaceEntry[]>();
  const codes = new Set<string>();
  let country = '';
  for (const line of tsv.split(/\r?\n/)) {
    if (/^[A-Z]{2}$/.test(line)) {
      country = line;
      codes.add(line);
      continue;
    }
    const [name, lat, lng, kind, counties] = line.split('\t');
    if (!country || !name || lng === undefined) {
      continue;
    }
    const key = foldName(name);
    const entry: PlaceEntry = {
      name,
      country,
      lat: Number(lat),
      lng: Number(lng),
    };
    addEntry(names, key, entry);
    if (kind) {
      entry.kind = kind as PlaceKind;
      entry.counties = counties ? counties.split(',') : [];
      addEntry(oldNames, simplifySpelling(key), entry);
    }
  }
  return {names, oldNames, countryNames: buildCountryNames(codes)};
}

interface ParsedPlace {
  /** Components from specific to general, without the country. */
  components: string[];
  country?: string;
}

function parsePlace(place: string, index: PlaceIndex): ParsedPlace {
  const components = place.split(',').map((part) =>
    part
      .replace(/\([^)]*\)/g, '')
      .trim()
      .replace(/\.+$/, ''),
  );
  while (components.length && !components[components.length - 1]) {
    components.pop();
  }
  const last = components[components.length - 1];
  const country = last ? index.countryNames.get(foldName(last)) : undefined;
  if (country) {
    components.pop();
  }
  return {components, country};
}

/** Entries matching a name, preferring those with identical diacritics. */
function preferExact(entries: PlaceEntry[], name: string): PlaceEntry[] {
  const wanted = lower(name);
  const exact = entries.filter((entry) => lower(entry.name) === wanted);
  return exact.length ? exact : entries;
}

function directMatches(name: string, index: PlaceIndex): PlaceEntry[] {
  return index.names.get(foldName(name)) || [];
}

const ALIASES_BY_NAME = new Map(
  PLACE_ALIASES.map(([alias, target, country]) => [
    foldName(alias),
    {target, country},
  ]),
);

function aliasMatches(name: string, index: PlaceIndex): PlaceEntry[] {
  const alias = ALIASES_BY_NAME.get(foldName(name));
  return alias
    ? directMatches(alias.target, index).filter(
        (entry) => entry.country === alias.country,
      )
    : [];
}

/** Words for the type of a place that may follow its name. */
const TYPE_SUFFIX =
  /\s+(socken|sn|(domkyrko|lands|stads)?förs(amling|aml)?|fs|distrikt|kommun|stad|kyrka|kapell)$/i;

/** The name, and the name without type: "Munktorps socken" -> "Munktorp". */
function nameVariants(name: string): string[] {
  const stripped = name.replace(TYPE_SUFFIX, '');
  if (stripped === name) {
    return [name];
  }
  return [
    name,
    stripped,
    ...(/.s$/.test(stripped) ? [stripped.slice(0, -1)] : []),
  ];
}

interface Matches {
  entries: PlaceEntry[];
  /** Found only in another country or by an old spelling. */
  uncertain: boolean;
}

const NO_MATCHES: Matches = {entries: [], uncertain: false};

function matchesInCountry(
  name: string,
  country: string,
  index: PlaceIndex,
): Matches {
  const usable = (entry: PlaceEntry) =>
    entry.country === country && entry.kind !== 'r';
  const variants = nameVariants(name);
  for (const variant of variants) {
    const direct = directMatches(variant, index).filter(usable);
    if (direct.length) {
      return {entries: preferExact(direct, variant), uncertain: false};
    }
    const alias = aliasMatches(variant, index).filter(usable);
    if (alias.length) {
      return {entries: alias, uncertain: false};
    }
  }
  for (const variant of variants) {
    const old = index.oldNames
      .get(simplifySpelling(foldName(variant)))
      ?.filter(usable);
    if (old?.length) {
      return {entries: old, uncertain: true};
    }
  }
  return NO_MATCHES;
}

/**
 * Towns with this name in all countries. Smaller places are left out, because
 * only a few countries have them.
 */
function townsAnywhere(name: string, index: PlaceIndex): PlaceEntry[] {
  const direct = directMatches(name, index).filter(
    ({kind}) => !kind || kind === 'c' || kind === 's',
  );
  return direct.length ? preferExact(direct, name) : aliasMatches(name, index);
}

function regionMatches(
  name: string,
  country: string | undefined,
  index: PlaceIndex,
): PlaceEntry[] {
  const region = name.replace(/s?\s+(län|county)$/i, '');
  return directMatches(region, index).filter(
    (entry) => entry.kind === 'r' && entry.country === country,
  );
}

function isSingleCountry(entries: PlaceEntry[]): boolean {
  return (
    entries.length > 0 &&
    entries.every((entry) => entry.country === entries[0].country)
  );
}

/** Importance of a place among others with the same name. */
function rank({kind}: PlaceEntry): number {
  switch (kind) {
    case 'f':
      return 0;
    case 't':
      return 1;
    case 'p':
    case 's':
      return 2;
    default:
      return 3;
  }
}

function highestRank(entries: PlaceEntry[]): PlaceEntry[] {
  const highest = Math.max(...entries.map(rank));
  return entries.filter((entry) => rank(entry) === highest);
}

/** What is known about the tree that a place string comes from. */
export interface TreeCountries {
  /** The country that most of the places are in. */
  home?: string;
  /** Countries that are named in the tree. */
  named: ReadonlySet<string>;
  /**
   * The middle of the places that are certain, to choose between places with
   * the same name.
   */
  center?: Coords;
}

function findMatches(
  parsed: ParsedPlace,
  i: number,
  countries: TreeCountries,
  index: PlaceIndex,
): Matches {
  const name = parsed.components[i];
  if (!name) {
    return NO_MATCHES;
  }
  if (parsed.country) {
    return matchesInCountry(name, parsed.country, index);
  }
  const home = countries.home
    ? matchesInCountry(name, countries.home, index)
    : NO_MATCHES;
  if (home.entries.some((entry) => rank(entry) >= 2) && !home.uncertain) {
    return home;
  }
  if (i === parsed.components.length - 1) {
    // Well-known cities, which farms may be named after.
    const city = aliasMatches(name, index);
    if (city.length && city[0].country !== countries.home) {
      return {entries: city, uncertain: true};
    }
    // The same name abroad is mostly a coincidence, unless the family has a
    // connection to that country.
    const towns = home.entries.length ? [] : townsAnywhere(name, index);
    if (isSingleCountry(towns) && countries.named.has(towns[0].country)) {
      return {entries: towns, uncertain: true};
    }
  }
  return home;
}

export function distanceKm(a: Coords, b: Coords): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The country that most of the places are in. */
export function findHomeCountry(
  places: string[],
  index: PlaceIndex,
): string | undefined {
  const votes = new Map<string, number>();
  const cache = new Map<string, string | undefined>();
  for (const place of places) {
    if (!cache.has(place)) {
      const parsed = parsePlace(place, index);
      let country = parsed.country;
      for (let i = 0; !country && i < parsed.components.length; i++) {
        const name = parsed.components[i];
        const matches = name ? townsAnywhere(name, index) : [];
        if (isSingleCountry(matches)) {
          country = matches[0].country;
        }
      }
      cache.set(place, country);
    }
    const country = cache.get(place);
    if (country) {
      votes.set(country, (votes.get(country) || 0) + 1);
    }
  }
  let best: string | undefined;
  for (const [country, count] of votes) {
    if (!best || count > (votes.get(best) || 0)) {
      best = country;
    }
  }
  return best;
}

/** Countries that are named in the places. */
export function findNamedCountries(
  places: string[],
  index: PlaceIndex,
): Set<string> {
  const result = new Set<string>();
  for (const place of new Set(places)) {
    const {country} = parsePlace(place, index);
    if (country) {
      result.add(country);
    }
  }
  return result;
}

interface Choice {
  best: PlaceEntry;
  ambiguous: boolean;
  uncertain?: boolean;
}

function distanceToAny(entry: PlaceEntry, others: Coords[]): number {
  return Math.min(...others.map((other) => distanceKm(entry, other)));
}

/** Whether a place is in one of the counties of a region. */
function isInRegion(entry: PlaceEntry, region: PlaceEntry[]): boolean {
  const county = entry.counties?.[0];
  return (
    county !== undefined &&
    region.some(({counties}) => counties?.includes(county))
  );
}

function isElsewhere(a: PlaceEntry, b: PlaceEntry): boolean {
  const parishes = a.kind === 'p' && b.kind === 'p';
  return distanceKm(a, b) > (parishes ? SAME_PARISH_KM : SAME_PLACE_KM);
}

function choose(
  entries: PlaceEntry[],
  context: PlaceEntry[],
  region: PlaceEntry[],
  center: Coords | undefined,
): Choice {
  if (context.length) {
    const distances = new Map(
      entries.map((entry) => [entry, distanceToAny(entry, context)]),
    );
    const distance = (entry: PlaceEntry) => distances.get(entry) || 0;
    const best = entries.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    // Others that are about as close to the more general place. A town list
    // has no small places, so the nearest one is good enough there.
    const ambiguous = entries.some(
      (entry) =>
        entry.kind &&
        distance(entry) < distance(best) + SAME_PLACE_KM &&
        isElsewhere(entry, best),
    );
    return {best, ambiguous};
  }
  const important = highestRank(entries);
  const mainCounty = (entry: PlaceEntry) =>
    region.some(({counties}) => counties?.[0] === entry.counties?.[0]);
  const inMainCounty = important.filter(mainCounty);
  const near = region.length || !center ? region : [center];
  const choices = inMainCounty.length ? inMainCounty : important;
  const best = near.length
    ? choices.reduce((a, b) =>
        distanceToAny(b, near) < distanceToAny(a, near) ? b : a,
      )
    : choices[0];
  return {
    best,
    ambiguous: important.some((entry) => isElsewhere(entry, best)),
    // A village in a county that the province only partly covers.
    uncertain: region.length > 0 && !mainCounty(best) && rank(best) < 2,
  };
}

/** Looks a place string up in the place list. */
export function lookupPlace(
  place: string,
  countries: TreeCountries,
  index: PlaceIndex,
): Resolution {
  const parsed = parsePlace(place, index);
  const {components} = parsed;
  if (!components.some((component) => component)) {
    return {unresolved: parsed.country ? 'country_only' : 'not_found'};
  }

  // A region only helps to choose between places with the same name.
  let region: PlaceEntry[] = [];
  const last = components[components.length - 1];
  const regions = regionMatches(last, parsed.country || countries.home, index);
  if (
    regions.length &&
    (/\s(län|county)$/i.test(last) ||
      !findMatches(
        parsed,
        components.length - 1,
        countries,
        index,
      ).entries.some((entry) => rank(entry) >= 2))
  ) {
    region = regions;
    components.pop();
    if (!components.some((component) => component)) {
      return {unresolved: 'country_only'};
    }
  }

  // From general to specific. The matches of a component have to be near those
  // of the more general one; others are most likely a coincidence.
  let context: PlaceEntry[] = [];
  let result: Located | undefined;
  for (let i = components.length - 1; i >= 0; i--) {
    const {entries: all, uncertain} = findMatches(parsed, i, countries, index);
    let entries = all;
    if (context.length) {
      entries = all.filter(
        (entry) =>
          distanceToAny(entry, context) <=
          (entry.kind ? MAX_DISTANCE_DETAILED_KM : MAX_DISTANCE_KM),
      );
    } else if (region.length) {
      entries = all.filter((entry) => isInRegion(entry, region));
    }
    if (!entries.length) {
      continue;
    }
    const choice = choose(entries, context, region, countries.center);
    const {best, ambiguous} = choice;
    result = {
      lat: best.lat,
      lng: best.lng,
      source: 'list',
      matched: best.name,
      approximate:
        i > 0 ||
        ambiguous ||
        !!choice.uncertain ||
        (uncertain && !context.length),
      ...(ambiguous ? {ambiguous} : {}),
    };
    // Villages are in parishes and towns, not in farms with the same name.
    context = i > 0 ? highestRank(entries) : entries;
  }
  return result || {unresolved: 'not_found'};
}

function median(values: number[]): number {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

function findCenter(
  places: string[],
  countries: TreeCountries,
  index: PlaceIndex,
): Coords | undefined {
  const certain = [...new Set(places)]
    .map((place) => lookupPlace(place, countries, index))
    .filter(isLocated)
    .filter(({approximate}) => !approximate);
  return certain.length
    ? {
        lat: median(certain.map(({lat}) => lat)),
        lng: median(certain.map(({lng}) => lng)),
      }
    : undefined;
}

/**
 * Resolves the places of all events. Manually placed coordinates take priority
 * over coordinates from the GEDCOM file, which take priority over the list.
 *
 * @param index The place list, or undefined if it could not be loaded.
 */
export function resolvePlaces(
  events: {place: string; coords?: Coords}[],
  index: PlaceIndex | undefined,
  manual: ReadonlyMap<string, Coords>,
): Resolution[] {
  const gedcomCoords = new Map<string, Coords>();
  for (const {place, coords} of events) {
    if (coords && !gedcomCoords.has(place)) {
      gedcomCoords.set(place, coords);
    }
  }
  const places = events.map((event) => event.place);
  const countries: TreeCountries = index
    ? {
        home: findHomeCountry(places, index),
        named: findNamedCountries(places, index),
      }
    : {named: new Set()};
  if (index) {
    countries.center = findCenter(places, countries, index);
  }
  const cache = new Map<string, Resolution>();

  return events.map(({place, coords}) => {
    const manualCoords = manual.get(place);
    if (manualCoords) {
      return {
        ...manualCoords,
        source: 'manual',
        matched: place,
        approximate: false,
      };
    }
    const fileCoords = coords || gedcomCoords.get(place);
    if (fileCoords) {
      return {
        ...fileCoords,
        source: 'gedcom',
        matched: place,
        approximate: false,
      };
    }
    let resolution = cache.get(place);
    if (!resolution) {
      resolution = index
        ? lookupPlace(place, countries, index)
        : {unresolved: 'not_found'};
      cache.set(place, resolution);
    }
    return resolution;
  });
}
