import {FamilyRecord, ModelData} from 'topola/model';
import {idToFamMap, idToIndiMap} from '../util/gedcom_util';
import {PlaceEvent} from './place_events';
import {Resolution} from './place_lookup';

/** Part of the tree, relative to the selected person. */
export type TreePart =
  | 'all'
  | 'ancestors'
  | 'father'
  | 'mother'
  | 'descendants'
  | 'close';

/** Limits ancestors to those through one parent of the selected person. */
export type AncestorSide = 'father' | 'mother';

export function ancestorSide(part: TreePart): AncestorSide | undefined {
  return part === 'father' || part === 'mother' ? part : undefined;
}

/** Whether a limit on the number of generations makes sense. */
export function hasGenerations(part: TreePart): boolean {
  return part !== 'all' && part !== 'close';
}

/** Parents in a family, or only one of them if a side is given. */
export function parentIds(
  fam: FamilyRecord | undefined,
  side?: AncestorSide,
): string[] {
  return [
    side === 'mother' ? undefined : fam?.husb,
    side === 'father' ? undefined : fam?.wife,
  ].filter((id): id is string => !!id);
}

/**
 * People in a part of the tree, with their distance in generations from the
 * selected person, who is always included. Returns undefined for the whole tree.
 */
export function peopleInPart(
  data: ModelData,
  selectedId: string,
  part: TreePart,
): Map<string, number> | undefined {
  if (part === 'all') {
    return undefined;
  }
  const indis = idToIndiMap(data);
  const fams = idToFamMap(data);
  const familiesOf = new Map<string, FamilyRecord[]>();
  for (const fam of data.fams) {
    for (const id of parentIds(fam)) {
      familiesOf.set(id, [...(familiesOf.get(id) || []), fam]);
    }
  }

  const parents = (id: string, side?: AncestorSide) => {
    const famc = indis.get(id)?.famc;
    return parentIds(famc ? fams.get(famc) : undefined, side);
  };
  const children = (id: string) =>
    (familiesOf.get(id) || []).flatMap((fam) => fam.children || []);

  const people = new Map([[selectedId, 0]]);
  if (part === 'close') {
    const partners = (familiesOf.get(selectedId) || []).flatMap((fam) =>
      parentIds(fam),
    );
    const famc = indis.get(selectedId)?.famc;
    const siblings = [
      ...((famc && fams.get(famc)?.children) || []),
      // Includes half-siblings.
      ...parents(selectedId).flatMap(children),
    ];
    for (const id of [
      ...parents(selectedId),
      ...siblings,
      ...partners,
      ...children(selectedId),
    ]) {
      if (!people.has(id)) {
        people.set(id, 1);
      }
    }
    return people;
  }

  // Breadth first, so that the lowest generation is found first. The map grows
  // while it is being iterated over. Checking for known people handles pedigree
  // collapse and cyclic data.
  for (const [id, generation] of people) {
    const next =
      part === 'descendants'
        ? children(id)
        : parents(id, generation === 0 ? ancestorSide(part) : undefined);
    for (const nextId of next) {
      if (!people.has(nextId)) {
        people.set(nextId, generation + 1);
      }
    }
  }
  return people;
}

/**
 * Keeps the events of the given people, and only those people in each event.
 *
 * @param resolutions Resolutions of `events`, in the same order.
 * @param people Generation by person, or undefined to keep everything.
 */
export function filterEvents(
  events: PlaceEvent[],
  resolutions: Resolution[],
  people: ReadonlyMap<string, number> | undefined,
  maxGenerations = Infinity,
): {events: PlaceEvent[]; resolutions: Resolution[]} {
  if (!people) {
    return {events, resolutions};
  }
  const result = {
    events: [] as PlaceEvent[],
    resolutions: [] as Resolution[],
  };
  events.forEach((event, i) => {
    const indiIds = event.indiIds.filter(
      (id) => (people.get(id) ?? NaN) <= maxGenerations,
    );
    if (indiIds.length) {
      result.events.push({...event, indiIds});
      result.resolutions.push(resolutions[i]);
    }
  });
  return result;
}
