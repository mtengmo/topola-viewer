import {GedcomEntry} from 'parse-gedcom';
import {GedcomData, getData, pointerToId} from '../util/gedcom_util';

/** Tags without text that is useful to search. */
const SKIPPED_TAGS = new Set(['CHAN', 'CONC', 'CONT', 'MAP']);

/** The length of the text shown around a match. */
const SNIPPET_LENGTH = 70;

/** Removes accents from letters, e.g. ó->o, ę->e. */
export function normalize(input: string) {
  return input
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0142/g, 'l'); // Special case: ł is not affected by NFD.
}

/** Adds the text of a record, including the notes and sources it refers to. */
function collect(
  entry: GedcomEntry,
  other: GedcomData['other'],
  lines: string[],
  seen: Set<GedcomEntry>,
) {
  for (const child of entry.tree) {
    if (SKIPPED_TAGS.has(child.tag)) {
      continue;
    }
    if (/^@[^@]+@$/.test(child.data.trim())) {
      // Links to people and families are skipped.
      const record = other[pointerToId(child.data.trim())];
      if (record && !seen.has(record)) {
        seen.add(record);
        const own = getData(record).join(' ').trim();
        if (own) {
          lines.push(own);
        }
        collect(record, other, lines, seen);
      }
    } else {
      const text = getData(child).join(' ').trim();
      if (text) {
        lines.push(text);
      }
    }
    collect(child, other, lines, seen);
  }
}

/** All text about a person, including the families the person is a partner in. */
export function personText(
  entry: GedcomEntry,
  gedcom: Partial<GedcomData>,
): string[] {
  const other = gedcom.other || {};
  const lines: string[] = [];
  const seen = new Set<GedcomEntry>();
  collect(entry, other, lines, seen);
  for (const link of entry.tree) {
    const family =
      link.tag === 'FAMS' && gedcom.fams?.[pointerToId(link.data)];
    if (family) {
      collect(family, other, lines, seen);
    }
  }
  return lines;
}

/** A search word, where * stands for any part of a word. */
function toPattern(word: string): RegExp {
  const parts = normalize(word)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(parts.join('\\S*'));
}

function snippet(line: string, index: number): string {
  const start = Math.max(0, index - SNIPPET_LENGTH / 2);
  const end = start + SNIPPET_LENGTH;
  return (
    (start > 0 ? '…' : '') +
    line.slice(start, end).trim() +
    (end < line.length ? '…' : '')
  );
}

/**
 * Returns a function that checks whether all words of the query occur in the
 * text of a person. The result is the text around the first word.
 */
export function textMatcher(
  query: string,
): (lines: string[]) => string | undefined {
  const words = query.split(/\s+/).filter((w) => w.replace(/\*/g, ''));
  // A single letter would match everyone.
  if (words.join('').replace(/\*/g, '').length < 2) {
    return () => undefined;
  }
  const patterns = words.map(toPattern);
  return (lines) => {
    const normalized = lines.map(normalize);
    if (!patterns.every((p) => normalized.some((line) => p.test(line)))) {
      return undefined;
    }
    const index = normalized.findIndex((line) => patterns[0].test(line));
    return snippet(lines[index], normalized[index].search(patterns[0]));
  };
}
