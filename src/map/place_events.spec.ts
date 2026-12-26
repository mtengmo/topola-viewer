import {parse} from 'parse-gedcom';
import {describe, expect, it} from 'vitest';
import {GedcomData, pointerToId} from '../util/gedcom_util';
import {collectPlaceEvents, parseCoordinate} from './place_events';

function gedcom(text: string): GedcomData {
  const result: GedcomData = {indis: {}, fams: {}, other: {}};
  for (const entry of parse(text)) {
    if (entry.tag === 'INDI') {
      result.indis[pointerToId(entry.pointer)] = entry;
    } else if (entry.tag === 'FAM') {
      result.fams[pointerToId(entry.pointer)] = entry;
    }
  }
  return result;
}

describe('parseCoordinate', () => {
  it('parses hemisphere letters and signed decimals', () => {
    expect(parseCoordinate('N59.61', 'lat')).toBe(59.61);
    expect(parseCoordinate('S12.3', 'lat')).toBe(-12.3);
    expect(parseCoordinate('E16.5', 'lng')).toBe(16.5);
    expect(parseCoordinate('W70', 'lng')).toBe(-70);
    expect(parseCoordinate('-33.9', 'lat')).toBe(-33.9);
    expect(parseCoordinate('+151.2', 'lng')).toBe(151.2);
  });

  it('rejects invalid values', () => {
    for (const value of ['', 'abc', 'N91', 'E16', 'N-5', '59,6', undefined]) {
      expect(parseCoordinate(value, 'lat')).toBeUndefined();
    }
    expect(parseCoordinate('W181', 'lng')).toBeUndefined();
    expect(parseCoordinate('N10', 'lng')).toBeUndefined();
  });
});

describe('collectPlaceEvents', () => {
  const data = gedcom(
    [
      '0 @I1@ INDI',
      '1 BIRT',
      '2 DATE 1 JAN 1900',
      '2 PLAC Sydney, Australia',
      '3 MAP',
      '4 LATI S33.87',
      '4 LONG E151.21',
      '1 _CUSTOM',
      '2 PLAC Falun',
      '1 DEAT',
      '1 RESI',
      '2 PLAC Lima',
      '3 MAP',
      '4 LATI S12',
      '4 LONG W77',
      '1 BURI',
      '2 PLAC Nowhere',
      '3 MAP',
      '4 LATI N99',
      '4 LONG E1',
      '0 @private_1@ INDI',
      '1 BIRT',
      '2 PLAC Secret',
      '0 @F1@ FAM',
      '1 HUSB @I1@',
      '1 WIFE @I2@',
      '1 MARR',
      '2 PLAC Ludvika',
      '0 @F2@ FAM',
      '1 HUSB @private_1@',
      '1 MARR',
      '2 PLAC Secret',
    ].join('\n'),
  );
  const events = collectPlaceEvents(data);

  it('collects events of any tag and skips private records', () => {
    expect(events.map((e) => [e.tag, e.place, e.indiIds])).toEqual([
      ['BIRT', 'Sydney, Australia', ['I1']],
      ['_CUSTOM', 'Falun', ['I1']],
      ['RESI', 'Lima', ['I1']],
      ['BURI', 'Nowhere', ['I1']],
      ['MARR', 'Ludvika', ['I1', 'I2']],
    ]);
  });

  it('reads coordinates and the date', () => {
    expect(events[0].coords).toEqual({lat: -33.87, lng: 151.21});
    expect(events[0].date).toBe('1 JAN 1900');
    expect(events[2].coords).toEqual({lat: -12, lng: -77});
    expect(events[3].coords).toBeUndefined();
  });
});
