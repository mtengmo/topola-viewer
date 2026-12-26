import {Coords} from './place_events';

const STORAGE_KEY = 'topola.map.manualPlaces';

function isValid(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    Math.abs(value[0]) <= 90 &&
    Math.abs(value[1]) <= 180
  );
}

/** Parses stored manual places, dropping invalid ones. */
export function parseManualPlaces(json: string | null): Map<string, Coords> {
  const result = new Map<string, Coords>();
  try {
    const stored: unknown = JSON.parse(json || '{}');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const [place, value] of Object.entries(stored)) {
        if (isValid(value)) {
          result.set(place, {lat: value[0], lng: value[1]});
        }
      }
    }
  } catch (_e) {
    // Corrupted data is ignored.
  }
  return result;
}

export function loadManualPlaces(): Map<string, Coords> {
  try {
    return parseManualPlaces(localStorage.getItem(STORAGE_KEY));
  } catch (_e) {
    return new Map();
  }
}

export function saveManualPlaces(places: ReadonlyMap<string, Coords>): void {
  try {
    const entries = [...places].map(([place, {lat, lng}]) => [
      place,
      [lat, lng],
    ]);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch (_e) {
    // Storage may be full or disabled. The places are kept for this session.
  }
}
