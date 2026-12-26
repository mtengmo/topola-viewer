// Builds the compact public/places.tsv used by the map view from data derived
// from GeoNames (CC-BY-4.0).
//
// Usage: node scripts/build_places.mjs <cities.json> [<CC.txt> ...]
//
// - cities.json: from the npm package "cities.json". Towns of all countries.
// - CC.txt: detailed GeoNames dump of one country, e.g. SE.txt from
//   https://download.geonames.org/export/dump/SE.zip. Replaces the towns of
//   that country with its towns, parishes, villages, farms and regions,
//   including their alternative names.
//
// Output format: a line with a country code starts a group, followed by
// `name\tlat\tlng[\tkind\tcounties]` lines. The last two are only there for the
// detailed countries. Kinds: c = town, s = small town, p = parish, t = village,
// f = farm, r = region. Counties are GeoNames admin1 codes; a region that is
// not a county has the codes of all counties it is in, the main ones first.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const [citiesFile, ...detailedFiles] = process.argv.slice(2);
if (!citiesFile) {
  console.error(
    'Usage: node scripts/build_places.mjs <cities.json> [<CC.txt> ...]',
  );
  process.exit(1);
}

const countries = new Map();

function add(country, rawName, rawLat, rawLng, kind, counties) {
  const name = String(rawName ?? '')
    .replace(/[\t\r\n]+/g, ' ')
    .trim();
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (
    !name ||
    !/^[A-Z]{2}$/.test(country) ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return;
  }
  if (!countries.has(country)) {
    countries.set(country, new Set());
  }
  const fields = [name, lat.toFixed(3), lng.toFixed(3)];
  countries
    .get(country)
    .add([...fields, ...(kind ? [kind, counties] : [])].join('\t'));
}

/** Islands that are also historical provinces. */
const PROVINCE_ISLANDS = new Set(['Öland', 'Gotland']);
/** Counties (admin1 codes) of the Swedish provinces and former counties. */
const SWEDISH_REGIONS = {
  Bohuslän: '28',
  Dalarna: '10',
  Dalsland: '28',
  Gotland: '05',
  Gästrikland: '03',
  Halland: '06,28',
  Hälsingland: '03',
  Härjedalen: '07',
  Lappland: '23,14',
  Medelpad: '24',
  Norrbotten: '14',
  Närke: '15',
  Småland: '08,12,09,06,16',
  Södermanland: '18,26',
  Uppland: '21,26,25,03',
  Värmland: '22,15',
  Västerbotten: '23,14',
  Västergötland: '28,08,06',
  Västmanland: '25,15,21,10',
  Ångermanland: '24,23',
  Öland: '09',
};
const FARM_CODES = new Set(['FRM', 'FRMS', 'FRMQ', 'EST', 'HSE', 'HSEC']);

function getKind(featureClass, code, population, name) {
  if (code === 'ADM1' || code === 'ADM1H' || code === 'RGN') {
    return 'r';
  }
  if (code === 'ISL' && PROVINCE_ISLANDS.has(name)) {
    return 'r';
  }
  if (code === 'ADM3' || code === 'ADM4' || code === 'CH') {
    return 'p';
  }
  if (featureClass === 'P') {
    if (/^PPL[AC]$/.test(code) || population >= 5000) {
      return 'c';
    }
    return population >= 1000 ? 's' : 't';
  }
  return FARM_CODES.has(code) ? 'f' : undefined;
}

/** Removes the type of an area or church from its name. */
function stripType(name) {
  return name
    .replace(
      /\s+(socken|distrikt|(domkyrko|lands|stads)?förs(amling|\.)?|kyrka|kapell|county)$/i,
      '',
    )
    .replace(/s?\s+län$/i, '');
}

function fold(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const detailed = new Set();
for (const file of detailedFiles) {
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const row = line.split('\t');
    const kind = getKind(row[6], row[7], Number(row[14]), row[1]);
    if (!kind) {
      continue;
    }
    const country = row[8];
    detailed.add(country);
    const counties =
      (kind === 'r' &&
        country === 'SE' &&
        SWEDISH_REGIONS[stripType(row[1])]) ||
      row[10];
    const names = new Map([[fold(stripType(row[1])), stripType(row[1])]]);
    // Alternative names in Latin script, without codes ("GOT", "2480") and
    // ASCII transliterations ("OEverlulea").
    for (const raw of row[3].split(',')) {
      const name = stripType(raw.trim());
      if (/^\p{Lu}?[\p{Script=Latin}\s:.'’-]{2,}$/u.test(name)) {
        const usable = !/^\p{Lu}{2}/u.test(name) && !/kommun/i.test(name);
        if (usable && !names.has(fold(name))) {
          names.set(fold(name), name);
        }
      }
    }
    for (const name of names.values()) {
      add(country, name, row[4], row[5], kind, counties);
    }
  }
}

for (const city of JSON.parse(readFileSync(citiesFile, 'utf8'))) {
  if (!detailed.has(city.country)) {
    add(city.country, city.name, city.lat, city.lng);
  }
}

const lines = [];
for (const code of [...countries.keys()].sort()) {
  lines.push(code, ...[...countries.get(code)].sort());
}

const output = fileURLToPath(new URL('../public/places.tsv', import.meta.url));
writeFileSync(output, lines.join('\n') + '\n');
console.log(
  `Wrote ${lines.length - countries.size} names in ${countries.size} countries`,
);
for (const code of detailed) {
  console.log(`${code}: ${countries.get(code).size} names`);
}
