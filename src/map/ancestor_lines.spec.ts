import {ModelData} from 'topola/model';
import {describe, expect, it} from 'vitest';
import {birthCoordinates, computeAncestorLines} from './ancestor_lines';
import {Coords} from './place_events';

/** Builds data from [child, father, mother] triples. */
function family(...triples: [string, string?, string?][]): ModelData {
  const ids = new Set(triples.flat().filter((id): id is string => !!id));
  const famc = new Map(triples.map(([child]) => [child, `F${child}`]));
  return {
    indis: [...ids].map((id) => ({id, famc: famc.get(id)})),
    fams: triples.map(([child, husb, wife]) => ({
      id: `F${child}`,
      husb,
      wife,
      children: [child],
    })),
  };
}

function places(...ids: string[]): Map<string, Coords> {
  return new Map(ids.map((id) => [id, {lat: id.charCodeAt(0), lng: 0}]));
}

function summary(data: ModelData, selected: string, located: string[]) {
  return computeAncestorLines(data, selected, places(...located)).map(
    (l) => `${l.parentId}>${l.childId}:${l.generation}${l.gap ? ' gap' : ''}`,
  );
}

describe('computeAncestorLines', () => {
  const data = family(['a', 'b', 'c'], ['b', 'd', 'e']);

  it('connects birthplaces with the generation of the parent', () => {
    expect(summary(data, 'a', ['a', 'b', 'c', 'd', 'e'])).toEqual([
      'b>a:1',
      'c>a:1',
      'd>b:2',
      'e>b:2',
    ]);
  });

  it('passes through people without a birthplace', () => {
    expect(summary(data, 'a', ['a', 'd'])).toEqual(['d>a:2 gap']);
  });

  it('starts at the first located ancestor', () => {
    expect(summary(data, 'a', ['b', 'd'])).toEqual(['d>b:2']);
  });

  it('can be limited to one side and a number of generations', () => {
    const all = places('a', 'b', 'c', 'd', 'e', 'f');
    const both = family(['a', 'b', 'c'], ['b', 'd', 'e'], ['c', 'f']);
    const parents = (options: Parameters<typeof computeAncestorLines>[3]) =>
      computeAncestorLines(both, 'a', all, options).map((l) => l.parentId);
    expect(parents({side: 'father'})).toEqual(['b', 'd', 'e']);
    expect(parents({side: 'mother'})).toEqual(['c', 'f']);
    expect(parents({maxGenerations: 1})).toEqual(['b', 'c']);
    expect(parents({side: 'father', maxGenerations: 1})).toEqual(['b']);
  });

  it('skips zero-length lines', () => {
    const coords = new Map([
      ['a', {lat: 1, lng: 1}],
      ['b', {lat: 1, lng: 1}],
    ]);
    expect(computeAncestorLines(data, 'a', coords)).toEqual([]);
  });

  it('does not repeat lines with pedigree collapse', () => {
    const collapsed = family(
      ['a', 'b', 'c'],
      ['b', 'd'],
      ['c', 'd'],
      ['d', 'e'],
    );
    expect(summary(collapsed, 'a', ['a', 'b', 'c', 'd', 'e'])).toEqual([
      'b>a:1',
      'c>a:1',
      'd>b:2',
      'd>c:2',
      'e>d:3',
    ]);
  });

  it('terminates with cyclic data', () => {
    const cyclic = family(['a', 'b'], ['b', 'a']);
    expect(summary(cyclic, 'a', ['a', 'b'])).toEqual(['b>a:1', 'a>b:2']);
    expect(summary(cyclic, 'a', [])).toEqual([]);
    expect(summary(cyclic, 'a', ['b'])).toEqual([]);
  });
});

describe('birthCoordinates', () => {
  it('prefers birth over christening', () => {
    const at = (lat: number) => ({
      lat,
      lng: 0,
      source: 'list' as const,
      matched: '',
      approximate: false,
    });
    const event = (tag: string, id: string) => ({
      tag,
      indiIds: [id],
      place: 'x',
    });
    const result = birthCoordinates(
      [
        event('CHR', 'a'),
        event('BIRT', 'a'),
        event('BAPM', 'b'),
        event('DEAT', 'c'),
      ],
      [at(1), at(2), at(3), at(4)],
    );
    expect([...result]).toEqual([
      ['a', {lat: 2, lng: 0}],
      ['b', {lat: 3, lng: 0}],
    ]);
  });
});
