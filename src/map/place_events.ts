import {GedcomEntry} from 'parse-gedcom';
import {GedcomData, getData, pointerToId} from '../util/gedcom_util';

export interface Coords {
  lat: number;
  lng: number;
}

/** An event with a place, taken from an individual or a family record. */
export interface PlaceEvent {
  tag: string;
  /** The TYPE of the event, used as the title of generic EVEN events. */
  type?: string;
  /** Individuals the event belongs to. Both spouses for family events. */
  indiIds: string[];
  place: string;
  /** Raw GEDCOM date. */
  date?: string;
  /** Coordinates stored in the GEDCOM file (PLAC > MAP). */
  coords?: Coords;
}

const PRIVATE_PREFIX = 'private_';

/**
 * Parses a GEDCOM LATI or LONG value such as "N59.61" or "W70". Signed decimal
 * numbers are accepted too. Returns undefined for invalid values.
 */
export function parseCoordinate(
  value: string | undefined,
  axis: 'lat' | 'lng',
): number | undefined {
  const match = /^([NSEW])?\s*([+-])?(\d+(?:\.\d*)?|\.\d+)$/i.exec(
    (value || '').trim(),
  );
  if (!match) {
    return undefined;
  }
  const [, letter, sign, digits] = match;
  const hemisphere = letter?.toUpperCase();
  const allowed = axis === 'lat' ? 'NS' : 'EW';
  if (hemisphere && (sign || !allowed.includes(hemisphere))) {
    return undefined;
  }
  const negative = sign === '-' || hemisphere === 'S' || hemisphere === 'W';
  const result = Number(digits) * (negative ? -1 : 1);
  return Math.abs(result) <= (axis === 'lat' ? 90 : 180) ? result : undefined;
}

function child(entry: GedcomEntry, tag: string): GedcomEntry | undefined {
  return entry.tree.find((subEntry) => subEntry.tag === tag);
}

function placeCoords(place: GedcomEntry): Coords | undefined {
  const map = child(place, 'MAP');
  if (!map) {
    return undefined;
  }
  const lat = parseCoordinate(child(map, 'LATI')?.data, 'lat');
  const lng = parseCoordinate(child(map, 'LONG')?.data, 'lng');
  return lat === undefined || lng === undefined ? undefined : {lat, lng};
}

function recordEvents(record: GedcomEntry, indiIds: string[]): PlaceEvent[] {
  const events: PlaceEvent[] = [];
  for (const event of record.tree) {
    const plac = child(event, 'PLAC');
    if (!plac) {
      continue;
    }
    const coords = placeCoords(plac);
    const place =
      getData(plac).join(' ').trim() ||
      (coords ? `${coords.lat}, ${coords.lng}` : '');
    if (!place) {
      continue;
    }
    events.push({
      tag: event.tag,
      type: child(event, 'TYPE')?.data || undefined,
      indiIds,
      place,
      date: child(event, 'DATE')?.data || undefined,
      coords,
    });
  }
  return events;
}

/** Collects all events that have a place, skipping private records. */
export function collectPlaceEvents(gedcom: GedcomData): PlaceEvent[] {
  const events: PlaceEvent[] = [];
  for (const [id, indi] of Object.entries(gedcom.indis)) {
    if (!id.startsWith(PRIVATE_PREFIX)) {
      events.push(...recordEvents(indi, [id]));
    }
  }
  for (const [id, fam] of Object.entries(gedcom.fams)) {
    if (id.startsWith(PRIVATE_PREFIX)) {
      continue;
    }
    const spouses = fam.tree
      .filter((entry) => entry.tag === 'HUSB' || entry.tag === 'WIFE')
      .map((entry) => pointerToId(entry.data));
    const visible = spouses.filter(
      (spouse) => !spouse.startsWith(PRIVATE_PREFIX),
    );
    // A family of only private people is skipped entirely.
    if (!spouses.length || visible.length) {
      events.push(...recordEvents(fam, visible));
    }
  }
  return events;
}
