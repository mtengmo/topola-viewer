# Public Directory

This directory contains static assets that are served directly by the web
server. In this project, files in the `public` directory are served at the root
path.

## Files

- [favicon.png](favicon.png): The icon displayed in the browser tab.
- `places.tsv`: Names and coordinates of populated places, used by the map view
  to locate GEDCOM places. A line with a country code starts a group, followed
  by `name<tab>latitude<tab>longitude[<tab>kind<tab>counties]` lines. Generated
  with `node scripts/build_places.mjs <cities.json> <SE.txt>` from the npm
  package [cities.json](https://github.com/lutangar/cities.json) 1.1.67 (towns
  of all countries) and
  [SE.zip](https://download.geonames.org/export/dump/SE.zip) of 2026-12-26
  (parishes, villages and farms in Sweden). Both are derived from the
  [GeoNames](https://www.geonames.org/) gazetteer. Licence:
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
