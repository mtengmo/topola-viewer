import {ModelData} from 'topola/model';
import {describe, expect, it} from 'vitest';
import {PlaceEvent} from './place_events';
import {Resolution} from './place_lookup';
import {filterEvents, peopleInPart, TreePart} from './tree_filter';

/** Builds data from [father, mother, children] triples. */
function tree(...families: [string, string, string[]][]): ModelData {
  const famc = new Map(
    families.flatMap(([, , children], i) =>
      children.map((child): [string, string] => [child, `F${i}`]),
    ),
  );
  const ids = new Set(families.flat(2).filter((id) => id));
  return {
    indis: [...ids].map((id) => ({id, famc: famc.get(id)})),
    fams: families.map(([husb, wife, children], i) => ({
      id: `F${i}`,
      husb: husb || undefined,
      wife: wife || undefined,
      children,
    })),
  };
}

const DATA = tree(
  ['ff', 'fm', ['father', 'uncle']],
  ['mf', 'mm', ['mother']],
  ['father', 'mother', ['me', 'sister']],
  ['father', 'other', ['half']],
  ['me', 'wife', ['son', 'daughter']],
  ['son', 'inlaw', ['grandson']],
  ['sister', '', ['niece']],
);

function people(part: TreePart, data = DATA, id = 'me') {
  return [...(peopleInPart(data, id, part) || [])]
    .map(([person, generation]) => `${person}:${generation}`)
    .sort();
}

describe('peopleInPart', () => {
  it('does not limit the whole tree', () => {
    expect(peopleInPart(DATA, 'me', 'all')).toBeUndefined();
  });

  it('finds ancestors', () => {
    expect(people('ancestors')).toEqual([
      'father:1',
      'ff:2',
      'fm:2',
      'me:0',
      'mf:2',
      'mm:2',
      'mother:1',
    ]);
  });

  it('finds ancestors through one parent', () => {
    expect(people('father')).toEqual(['father:1', 'ff:2', 'fm:2', 'me:0']);
    expect(people('mother')).toEqual(['me:0', 'mf:2', 'mm:2', 'mother:1']);
  });

  it('finds descendants without their partners', () => {
    expect(people('descendants')).toEqual([
      'daughter:1',
      'grandson:2',
      'me:0',
      'son:1',
    ]);
  });

  it('finds the close family, including half-siblings', () => {
    expect(people('close')).toEqual([
      'daughter:1',
      'father:1',
      'half:1',
      'me:0',
      'mother:1',
      'sister:1',
      'son:1',
      'wife:1',
    ]);
  });

  it('uses the closest generation with pedigree collapse', () => {
    const data = tree(
      ['x', 'y', ['father', 'grandmother']],
      ['', 'grandmother', ['mother']],
      ['father', 'mother', ['me']],
    );
    expect(people('ancestors', data)).toContain('x:2');
    expect(people('mother', data)).toContain('x:3');
  });

  it('handles cyclic data and unknown people', () => {
    const cyclic = tree(['a', '', ['b']], ['b', '', ['a']]);
    expect(people('ancestors', cyclic, 'a')).toEqual(['a:0', 'b:1']);
    expect(people('descendants', cyclic, 'a')).toEqual(['a:0', 'b:1']);
    expect(people('close', DATA, 'unknown')).toEqual(['unknown:0']);
  });
});

describe('filterEvents', () => {
  const event = (place: string, ...indiIds: string[]): PlaceEvent => ({
    tag: 'EVEN',
    place,
    indiIds,
  });
  const events = [
    event('A', 'me', 'wife'),
    event('B', 'uncle'),
    event('C', 'ff'),
    event('D'),
  ];
  const resolutions = events.map((): Resolution => ({unresolved: 'not_found'}));

  function places(part: TreePart, maxGenerations?: number) {
    const result = filterEvents(
      events,
      resolutions,
      peopleInPart(DATA, 'me', part),
      maxGenerations,
    );
    // The resolutions still belong to their events.
    result.resolutions.forEach((resolution, i) =>
      expect(resolution).toBe(
        resolutions[
          events.findIndex((e) => e.place === result.events[i].place)
        ],
      ),
    );
    return result.events.map((e) => `${e.place}:${e.indiIds.join()}`);
  }

  it('keeps everything for the whole tree', () => {
    expect(places('all')).toEqual(['A:me,wife', 'B:uncle', 'C:ff', 'D:']);
  });

  it('keeps only people in the part', () => {
    expect(places('ancestors')).toEqual(['A:me', 'C:ff']);
    expect(places('close')).toEqual(['A:me,wife']);
  });

  it('limits the generations', () => {
    expect(places('ancestors', 1)).toEqual(['A:me']);
    expect(places('ancestors', 2)).toEqual(['A:me', 'C:ff']);
  });
});
