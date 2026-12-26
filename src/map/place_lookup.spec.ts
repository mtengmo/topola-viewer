import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {
  buildPlaceIndex,
  findHomeCountry,
  lookupPlace,
  PLACE_ALIASES,
  resolvePlaces,
} from './place_lookup';

const index = buildPlaceIndex(
  [
    'AR',
    'Lia\t-30\t-60',
    'FI',
    'Helsinki\t60.170\t24.935',
    'Simo\t65.667\t25.050',
    'Turku\t60.451\t22.269',
    'SE',
    'Borås\t57.721\t12.940',
    'Boras\t65.000\t20.000',
    'Gothenburg\t57.707\t11.967',
    'Kil\t59.500\t13.300',
    'Ludvika\t60.150\t15.188',
    'Sala\t59.920\t16.607',
    'Torp\t62.000\t16.000',
    'Torp\t58.000\t13.000',
    'Uppsala\t59.859\t17.639',
    'US',
    'Boston\t42.358\t-71.060',
    'Falun\t38.800\t-97.700',
    'Gothenburg\t40.929\t-100.167',
    'Ludvika\t40.000\t-90.000',
    'Portland\t43.661\t-70.255',
    'Portland\t45.523\t-122.676',
    'Portsmouth\t43.072\t-70.763',
    'Salem\t42.519\t-70.897',
    'Worcester\t42.263\t-71.802',
  ].join('\n'),
);

const home = (country: string, ...named: string[]) => ({
  home: country,
  named: new Set(named),
});

const located = (
  lat: number,
  lng: number,
  matched: string,
  approximate = false,
) => ({lat, lng, matched, approximate, source: 'list'});

describe('lookupPlace', () => {
  it('matches the first component exactly', () => {
    expect(lookupPlace('Simo, Finland', home('SE'), index)).toEqual(
      located(65.667, 25.05, 'Simo'),
    );
  });

  it('marks a match of a more general component as approximate', () => {
    expect(lookupPlace('Backbyn, Ludvika', home('SE'), index)).toEqual(
      located(60.15, 15.188, 'Ludvika', true),
    );
  });

  it('does not use a foreign match of a specific component', () => {
    expect(lookupPlace('Lia, Munktorp', home('SE'), index)).toEqual({
      unresolved: 'not_found',
    });
  });

  it('never places a country', () => {
    for (const place of ['Sverige', ', , Sweden', 'USA', 'Suomi']) {
      expect(lookupPlace(place, home('SE'), index)).toEqual({
        unresolved: 'country_only',
      });
    }
  });

  it('matches case-insensitively, exact diacritics first', () => {
    expect(lookupPlace('BORÅS', home('SE'), index)).toEqual(
      located(57.721, 12.94, 'Borås'),
    );
    expect(lookupPlace('boras, Sweden', home('US'), index)).toEqual(
      located(65, 20, 'Boras'),
    );
  });

  it('understands aliases and ignores parentheses', () => {
    expect(lookupPlace('Göteborg (O), Sverige', home('US'), index)).toEqual(
      located(57.707, 11.967, 'Gothenburg'),
    );
    expect(lookupPlace('Åbo', home('FI'), index)).toEqual(
      located(60.451, 22.269, 'Turku'),
    );
  });

  it('accepts a foreign town only in a country named in the tree', () => {
    expect(lookupPlace('Simo', home('SE'), index)).toEqual({
      unresolved: 'not_found',
    });
    expect(lookupPlace('Simo', home('SE', 'FI'), index)).toEqual(
      located(65.667, 25.05, 'Simo', true),
    );
  });

  it('knows big foreign cities', () => {
    expect(lookupPlace('Helsingfors', home('SE'), index)).toEqual(
      located(60.17, 24.935, 'Helsinki', true),
    );
  });

  it('rejects a specific match far from the general one', () => {
    // Kil is more than 150 km from Uppsala.
    expect(lookupPlace('Kil, Uppsala', home('SE'), index)).toEqual(
      located(59.859, 17.639, 'Uppsala', true),
    );
  });

  it('picks the candidate nearest the general component', () => {
    expect(lookupPlace('Portland, Portsmouth', home('US'), index)).toEqual(
      located(43.661, -70.255, 'Portland'),
    );
    expect(lookupPlace('Torp, Sweden', home('SE'), index)).toEqual({
      ...located(62, 16, 'Torp', true),
      ambiguous: true,
    });
  });
});

describe('findHomeCountry', () => {
  it('counts explicit countries and unambiguous names', () => {
    const places = ['Boston', 'Salem, USA', 'Worcester', 'Sala', 'Sweden'];
    expect(findHomeCountry(places, index)).toBe('US');
  });

  it('is used for ambiguous names', () => {
    const resolutions = resolvePlaces(
      [{place: 'Boston'}, {place: 'Salem'}, {place: 'Ludvika'}],
      index,
      new Map(),
    );
    expect(resolutions[2]).toEqual(located(40, -90, 'Ludvika'));
  });
});

describe('resolvePlaces', () => {
  const coords = {lat: -1, lng: -2};

  it('prefers manual, then GEDCOM coordinates, then the list', () => {
    const events = [
      {place: 'Sala'},
      {place: 'Sala', coords},
      {place: 'Uppsala', coords},
      {place: 'Ludvika'},
    ];
    const manual = new Map([['Uppsala', {lat: 3, lng: 4}]]);
    const result = resolvePlaces(events, index, manual);
    expect(result[0]).toMatchObject({...coords, source: 'gedcom'});
    expect(result[1]).toMatchObject({...coords, source: 'gedcom'});
    expect(result[2]).toMatchObject({lat: 3, lng: 4, source: 'manual'});
    expect(result[3]).toMatchObject({source: 'list'});
  });

  it('works without the list', () => {
    expect(
      resolvePlaces(
        [{place: 'Sala', coords}, {place: 'Ludvika'}],
        undefined,
        new Map(),
      ),
    ).toEqual([
      {...coords, source: 'gedcom', matched: 'Sala', approximate: false},
      {unresolved: 'not_found'},
    ]);
  });
});

describe('places.tsv', () => {
  const full = buildPlaceIndex(readFileSync('public/places.tsv', 'utf8'));

  it('contains the target of every alias', () => {
    const missing = PLACE_ALIASES.filter(([, target, country]) =>
      [...full.names.values()].every((entries) =>
        entries.every((e) => e.name !== target || e.country !== country),
      ),
    );
    expect(missing).toEqual([]);
  });

  it('resolves the examples', () => {
    expect(lookupPlace('Simo, Finland', home('SE'), full)).toMatchObject({
      matched: 'Simo',
      approximate: false,
    });
    expect(lookupPlace('Backbyn, Ludvika', home('SE'), full)).toMatchObject({
      matched: 'Ludvika',
      approximate: true,
    });
  });

  it('finds Swedish parishes, villages and regions', () => {
    const lookup = (place: string) => lookupPlace(place, home('SE'), full);
    // There is also a town called Sura in Russia.
    for (const place of ['Sura', 'Sura socken', 'Olberga, Sura']) {
      const result = lookup(place);
      expect(result).toMatchObject({approximate: false});
      expect(result).toHaveProperty('lat', expect.closeTo(59.7, 1));
      expect(result).toHaveProperty('lng', expect.closeTo(16.2, 0));
    }
    expect(lookup('Håkanstorp, Sura')).toMatchObject({
      matched: 'Sura',
      approximate: true,
    });
    // The nearest Lia is in another parish.
    expect(lookup('Lia, Munktorp')).toMatchObject({
      matched: 'Munktorp',
      approximate: true,
    });
    expect(lookup('Säby')).toMatchObject({ambiguous: true, approximate: true});
    expect(lookup('Säby, Västmanland')).toHaveProperty(
      'lat',
      expect.closeTo(59.55, 1),
    );
    expect(lookup('Köpenhamn')).toMatchObject({matched: 'Copenhagen'});
    expect(lookup('Stockholms län')).toEqual({unresolved: 'country_only'});
    expect(lookup('Dalarna, Sverige')).toEqual({unresolved: 'country_only'});
  });

  it('only finds places in the given province or county', () => {
    // There is a bigger Berg near Linköping, in Östergötland.
    for (const place of [
      'Berg, Västmanland',
      'Berg, Västmanlands län',
      'Berg, Västmanland, Sverige',
    ]) {
      const result = lookupPlace(place, home('SE'), full);
      expect(result).toHaveProperty('lat', expect.closeTo(59.6, 0));
      expect(result).toHaveProperty('lng', expect.closeTo(16.1, 0));
    }
    expect(lookupPlace('Berg, Östergötland', home('SE'), full)).toHaveProperty(
      'lat',
      expect.closeTo(58.5, 0),
    );
    // Nora is in the province of Västmanland, but in Örebro county.
    expect(lookupPlace('Nora, Västmanland', home('SE'), full)).toHaveProperty(
      'lng',
      expect.closeTo(15.04, 1),
    );
    expect(
      lookupPlace('Malmö, Västmanland', home('SE'), full),
    ).not.toHaveProperty('lat', expect.closeTo(55.6, 0));
  });

  it('treats the centre and the church of a parish as one place', () => {
    for (const place of ['Grangärde', 'Stora Tuna', 'Munktorp']) {
      expect(lookupPlace(place, home('SE'), full)).toMatchObject({
        approximate: false,
      });
    }
  });

  it('prefers the place nearest the other places of the tree', () => {
    const lat = (places: string[]) =>
      resolvePlaces(
        places.map((place) => ({place})),
        full,
        new Map(),
      )[0];
    expect(lat(['Säby', 'Västerås', 'Munktorp', 'Köping'])).toMatchObject({
      ambiguous: true,
      lat: expect.closeTo(59.55, 1),
    });
    expect(lat(['Säby', 'Malmö', 'Landskrona', 'Lund'])).toMatchObject({
      ambiguous: true,
      lat: expect.closeTo(55.9, 1),
    });
  });

  it('does not trust a common name without a province', () => {
    const [berg] = resolvePlaces(
      ['Berg', 'Västerås', 'Munktorp', 'Köping'].map((place) => ({place})),
      full,
      new Map(),
    );
    expect(berg).toMatchObject({
      ambiguous: true,
      lat: expect.closeTo(59.6, 0),
      lng: expect.closeTo(16.1, 0),
    });
    expect(lookupPlace('Vi, Västmanland', home('SE'), full)).toMatchObject({
      approximate: true,
    });
  });

  it('understands old spellings', () => {
    for (const [old, modern] of [
      ['Carlstad', 'Karlstad'],
      ['Wästerås', 'Västerås'],
      ['Wester Färnebo', 'Västerfärnebo'],
      ['Hedemora stadsförsamling', 'Hedemora'],
    ]) {
      const expected = lookupPlace(modern, home('SE'), full);
      expect(lookupPlace(old, home('SE'), full)).toMatchObject({
        lat: 'lat' in expected ? expected.lat : 0,
      });
    }
  });
});
