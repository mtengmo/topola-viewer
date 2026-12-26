import {ModelData} from 'topola/model';
import {idToFamMap, idToIndiMap} from '../util/gedcom_util';
import {Coords, PlaceEvent} from './place_events';
import {isLocated, Resolution} from './place_lookup';
import {AncestorSide, parentIds} from './tree_filter';

export interface AncestorLine {
  parentId: string;
  childId: string;
  /** Birthplace of the parent. */
  from: Coords;
  /** Birthplace of the child. */
  to: Coords;
  /** Generation of the parent, 1 being the parents of the selected person. */
  generation: number;
  /** True if people without a located birthplace were skipped. */
  gap: boolean;
}

/**
 * Located birthplace of each person: from the birth, or otherwise the
 * christening or baptism.
 *
 * @param resolutions Resolutions of `events`, in the same order.
 */
export function birthCoordinates(
  events: PlaceEvent[],
  resolutions: Resolution[],
): Map<string, Coords> {
  const result = new Map<string, Coords>();
  for (const tags of [['BIRT'], ['CHR', 'BAPM']]) {
    events.forEach((event, i) => {
      const resolution = resolutions[i];
      if (!tags.includes(event.tag) || !isLocated(resolution)) {
        return;
      }
      for (const id of event.indiIds) {
        if (!result.has(id)) {
          result.set(id, {lat: resolution.lat, lng: resolution.lng});
        }
      }
    });
  }
  return result;
}

interface Step {
  id: string;
  generation: number;
  /** The nearest located person on the way down to the selected person. */
  anchor?: {id: string; coords: Coords};
  gap: boolean;
}

/**
 * Lines connecting the birthplaces of the ancestors of the selected person.
 *
 * @param options.side Only ancestors through this parent.
 * @param options.maxGenerations Only this many generations back.
 */
export function computeAncestorLines(
  data: ModelData,
  selectedId: string,
  birthplaces: ReadonlyMap<string, Coords>,
  options: {side?: AncestorSide; maxGenerations?: number} = {},
): AncestorLine[] {
  const {side, maxGenerations = Infinity} = options;
  const indis = idToIndiMap(data);
  const fams = idToFamMap(data);
  const lines = new Map<string, AncestorLine>();
  const visited = new Set<string>();

  const selected = birthplaces.get(selectedId);
  const queue: Step[] = [
    {
      id: selectedId,
      generation: 0,
      anchor: selected && {id: selectedId, coords: selected},
      gap: false,
    },
  ];

  // Breadth first, so that the lowest generation is found first. The queue
  // grows while it is being processed.
  for (let i = 0; i < queue.length; i++) {
    const {id, generation, anchor, gap} = queue[i];
    if (generation >= maxGenerations) {
      break;
    }
    const famc = indis.get(id)?.famc;
    const fam = famc ? fams.get(famc) : undefined;
    for (const parentId of parentIds(fam, generation ? undefined : side)) {
      if (!indis.has(parentId)) {
        continue;
      }
      const coords = birthplaces.get(parentId);
      if (
        coords &&
        anchor &&
        (coords.lat !== anchor.coords.lat || coords.lng !== anchor.coords.lng)
      ) {
        const key = [
          coords.lat,
          coords.lng,
          anchor.coords.lat,
          anchor.coords.lng,
        ].join();
        const existing = lines.get(key);
        // A direct line replaces one that skips people.
        if (!existing || (existing.gap && !gap)) {
          lines.set(key, {
            parentId,
            childId: anchor.id,
            from: coords,
            to: anchor.coords,
            generation: generation + 1,
            gap,
          });
        }
      }
      const next: Step = {
        id: parentId,
        generation: generation + 1,
        anchor: coords ? {id: parentId, coords} : anchor,
        gap: coords ? false : !!anchor,
      };
      // Each person is visited once per line, which handles pedigree collapse
      // and cyclic data.
      const state = JSON.stringify([next.id, next.anchor?.id, next.gap]);
      if (!visited.has(state)) {
        visited.add(state);
        queue.push(next);
      }
    }
  }
  return [...lines.values()];
}
