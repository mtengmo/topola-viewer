import naturalSort from 'javascript-natural-sort';
import lunr, {PipelineFunction} from 'lunr';
import lunrDe from 'lunr-languages/lunr.de';
import lunrFr from 'lunr-languages/lunr.fr';
import lunrIt from 'lunr-languages/lunr.it';
import lunrRu from 'lunr-languages/lunr.ru';
import lunrStemmer from 'lunr-languages/lunr.stemmer.support';
import {GedcomEntry} from 'parse-gedcom';
import {FamilyRecord, ModelData, PersonRecord} from 'topola/model';
import {GedcomData, idToFamMap, idToIndiMap} from '../util/gedcom_util';
import {normalize, personText, textMatcher} from './full_text';
import {getSearchName, SearchName} from './search_name';

lunrStemmer(lunr);
lunrDe(lunr);
lunrFr(lunr);
lunrIt(lunr);
lunrRu(lunr);

const MAX_NAME_RESULTS = 8;
const MAX_RESULTS = 25;

export interface SearchResult {
  id: string;
  indi: PersonRecord;
  /** The name to show, which is the birth name. */
  name: string;
  marriedNames: string[];
  /** The matching text, for people found by something else than the name. */
  match?: string;
}

export interface SearchIndex {
  search(input: string): SearchResult[];
}

/** Comparator to sort by score first, then by id. */
function compare(a: lunr.Index.Result, b: lunr.Index.Result) {
  if (a.score !== b.score) {
    return b.score - a.score;
  }
  return naturalSort(a.ref, b.ref);
}

/** Returns all last names of all husbands as a space-separated string. */
function getHusbandLastName(
  indi: PersonRecord,
  indiMap: Map<string, PersonRecord>,
  famMap: Map<string, FamilyRecord>,
): string {
  return (indi.fams || [])
    .map((famId) => famMap.get(famId))
    .map((fam) => fam && fam.husb)
    .map((husbId) => husbId && indiMap.get(husbId))
    .map((husband) => husband && husband.lastName)
    .join(' ');
}

class LunrSearchIndex implements SearchIndex {
  private index!: lunr.Index;
  private indiMap: Map<string, PersonRecord>;
  private famMap: Map<string, FamilyRecord>;
  private names = new Map<string, SearchName>();
  private texts = new Map<string, string[]>();

  constructor(
    data: ModelData,
    private gedcomIndis: {[id: string]: GedcomEntry},
    private gedcom: Partial<GedcomData>,
  ) {
    this.indiMap = idToIndiMap(data);
    this.famMap = idToFamMap(data);
  }

  initialize() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.index = lunr(function () {
      //Trimmer will break non-latin characters, so custom multilingual implementation must be used
      self.initMultiLingualLunrWithoutTrimmer(this, [
        'de',
        'en',
        'fr',
        'it',
        'ru',
      ]);
      this.ref('id');
      this.field('id');
      this.field('name', {boost: 10});
      this.field('normalizedName', {boost: 8});
      this.field('marriedName', {boost: 8});
      this.field('normalizedMarriedName', {boost: 6});
      this.field('spouseLastName', {boost: 2});
      this.field('normalizedSpouseLastName', {boost: 2});

      self.indiMap.forEach((indi) => {
        const searchName = getSearchName(indi, self.gedcomIndis[indi.id]);
        self.names.set(indi.id, searchName);
        const entry = self.gedcomIndis[indi.id];
        if (entry && !indi.id.startsWith('private_')) {
          self.texts.set(indi.id, personText(entry, self.gedcom));
        }
        const name = searchName.name;
        const marriedName = searchName.marriedNames.join(' ');
        const spouseLastName = getHusbandLastName(
          indi,
          self.indiMap,
          self.famMap,
        );
        this.add({
          id: indi.id,
          name,
          normalizedName: normalize(name),
          marriedName,
          normalizedMarriedName: normalize(marriedName),
          spouseLastName,
          normalizedSpouseLastName: normalize(spouseLastName),
        });
      });
    });
  }

  private initMultiLingualLunrWithoutTrimmer(
    lunrInstance: lunr.Builder,
    languages: string[],
  ): void {
    const pipelineFunctions: PipelineFunction[] = [];
    const searchPipelineFunctions: PipelineFunction[] = [];
    languages.forEach((language) => {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      const lunrLanguage = lunr[language];
      if (language === 'en') {
        pipelineFunctions.unshift(lunr.stopWordFilter);
        pipelineFunctions.push(lunr.stemmer);
        searchPipelineFunctions.push(lunr.stemmer);
      } else {
        if (lunrLanguage.stopWordFilter) {
          pipelineFunctions.unshift(lunrLanguage.stopWordFilter);
        }
        if (lunrLanguage.stemmer) {
          pipelineFunctions.push(lunrLanguage.stemmer);
          searchPipelineFunctions.push(lunrLanguage.stemmer);
        }
      }
    });
    lunrInstance.pipeline.reset();
    lunrInstance.pipeline.add(...pipelineFunctions);

    if (lunrInstance.searchPipeline) {
      lunrInstance.searchPipeline.reset();
      lunrInstance.searchPipeline.add(...searchPipelineFunctions);
    }
  }

  public search(input: string): SearchResult[] {
    const byName = this.searchNames(input)
      .sort(compare)
      .slice(0, MAX_NAME_RESULTS)
      .map((result) => this.toResult(result.ref));
    const found = new Set(byName.map((result) => result.id));
    const matcher = textMatcher(input);
    const byText: SearchResult[] = [];
    for (const [id, lines] of this.texts) {
      if (byName.length + byText.length >= MAX_RESULTS) {
        break;
      }
      const match = found.has(id) ? undefined : matcher(lines);
      if (match !== undefined) {
        byText.push({...this.toResult(id), match});
      }
    }
    return [...byName, ...byText];
  }

  private searchNames(input: string): lunr.Index.Result[] {
    const query = input
      .split(' ')
      .filter((s) => !!s)
      .map((s) => (s.includes('*') ? s : `${s} ${s}*`))
      .join(' ');
    try {
      return this.index.search(query);
    } catch (_e) {
      // Characters such as ":" have a special meaning in lunr queries.
      return [];
    }
  }

  private toResult(id: string): SearchResult {
    return {
      id,
      indi: this.indiMap.get(id) || {id, firstName: 'INDI NOT FOUND'},
      ...(this.names.get(id) || {name: 'INDI NOT FOUND', marriedNames: []}),
    };
  }
}

/** Builds a search index from data. */
export function buildSearchIndex(
  data: ModelData,
  gedcomIndis: {[id: string]: GedcomEntry} = {},
  gedcom: Partial<GedcomData> = {},
): SearchIndex {
  const index = new LunrSearchIndex(data, gedcomIndis, gedcom);
  index.initialize();
  return index;
}
