import {GedcomEntry} from 'parse-gedcom';
import {describe, expect, it} from 'vitest';
import {personText, textMatcher} from './full_text';

function entry(tag: string, data = '', tree: GedcomEntry[] = []): GedcomEntry {
  return {level: 0, pointer: '', tag, data, tree};
}

const person = entry('INDI', '', [
  entry('OCCU', 'Skogsarbetare'),
  entry('EVEN', '', [
    entry('PLAC', 'Örebro', [entry('MAP', '', [entry('LATI', 'N59')])]),
    entry('NOTE', '@N1@'),
  ]),
  entry('FAMS', '@F1@'),
]);

const gedcom = {
  fams: {
    F1: entry('FAM', '', [
      entry('HUSB', '@I1@'),
      entry('MARR', '', [entry('PLAC', 'Bromma kyrka')]),
    ]),
  },
  other: {N1: entry('NOTE', 'Stal koppar', [entry('CONT', 'från bruket')])},
};

describe('full-text search', () => {
  const lines = personText(person, gedcom);

  it('collects events, shared notes and family events', () => {
    expect(lines).toEqual([
      'Skogsarbetare',
      'Örebro',
      'Stal koppar från bruket',
      'Bromma kyrka',
    ]);
  });

  it('matches parts of words, ignoring case and accents', () => {
    expect(textMatcher('ARBET')(lines)).toBe('Skogsarbetare');
    expect(textMatcher('orebro')(lines)).toBe('Örebro');
  });

  it('supports * as a wildcard', () => {
    expect(textMatcher('skog*are')(lines)).toBe('Skogsarbetare');
    expect(textMatcher('skog*kyrka')(lines)).toBeUndefined();
  });

  it('requires every word', () => {
    expect(textMatcher('koppar bromma')(lines)).toBeDefined();
    expect(textMatcher('koppar uppsala')(lines)).toBeUndefined();
  });

  it('ignores queries that are too short', () => {
    expect(textMatcher('a')(lines)).toBeUndefined();
    expect(textMatcher('**')(lines)).toBeUndefined();
  });
});
