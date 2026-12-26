import {Button, Checkbox, NativeSelect, Paper} from '@mantine/core';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {FormattedMessage, useIntl} from 'react-intl';
import {parseGedcomDate} from 'topola/gedcom';
import {getName, IndiInfo, TopolaData} from '../util/gedcom_util';
import {
  AncestorLine,
  birthCoordinates,
  computeAncestorLines,
} from './ancestor_lines';
import './family_map.css';
import {loadManualPlaces, saveManualPlaces} from './manual_places';
import {MapKey} from './map_key';
import {collectPlaceEvents, Coords, PlaceEvent} from './place_events';
import {
  buildPlaceIndex,
  isLocated,
  Located,
  PlaceIndex,
  Resolution,
  resolvePlaces,
} from './place_lookup';
import {PlacePopup, PopupData} from './place_popup';
import {
  ancestorSide,
  filterEvents,
  hasGenerations,
  peopleInPart,
  TreePart,
} from './tree_filter';
import {PlaceSummary, UnmappedPanel} from './unmapped_panel';

interface Props {
  data: TopolaData;
  selection: IndiInfo;
  onSelection: (indiInfo: IndiInfo) => void;
  /** Called once after the initial render. */
  onFirstRender?: () => void;
}

/** A dot on the map: all events at one coordinate. */
interface Dot extends Coords {
  key: string;
  approximate: boolean;
  events: {event: PlaceEvent; location: Located}[];
  indiIds: Set<string>;
}

/**
 * Line colours by generation: dark on light map tiles, and easy to tell apart
 * between neighbouring generations.
 */
const GENERATION_COLORS = [
  '#1c3fb5',
  '#c2185b',
  '#00796b',
  '#7b1fa2',
  '#8d4a00',
  '#3d6b1f',
  '#424242',
];

const DOT_COLOR = '#1971c2';
const SELECTED_COLOR = '#e8590c';
const WORLD_CENTER: L.LatLngTuple = [30, 10];

function generationColor(generation: number): string {
  return GENERATION_COLORS[Math.min(generation, GENERATION_COLORS.length) - 1];
}

/** Opens in a new tab so that the loaded data is not lost. */
function link(url: string, text: string): string {
  return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
}

let indexPromise: Promise<PlaceIndex> | undefined;

function loadPlaceIndex(): Promise<PlaceIndex> {
  if (!indexPromise) {
    indexPromise = fetch(`${import.meta.env.BASE_URL}places.tsv`)
      .then(async (response) => {
        const index = buildPlaceIndex(response.ok ? await response.text() : '');
        if (!index.names.size) {
          throw new Error('Failed to load the place list');
        }
        return index;
      })
      .catch((error) => {
        // Allow retrying when the map is opened again.
        indexPromise = undefined;
        throw error;
      });
  }
  return indexPromise;
}

function groupDots(events: PlaceEvent[], resolutions: Resolution[]): Dot[] {
  const dots = new Map<string, Dot>();
  events.forEach((event, i) => {
    const location = resolutions[i];
    if (!isLocated(location)) {
      return;
    }
    const key = `${location.lat.toFixed(5)},${location.lng.toFixed(5)}`;
    let dot = dots.get(key);
    if (!dot) {
      dot = {
        key,
        lat: location.lat,
        lng: location.lng,
        approximate: true,
        events: [],
        indiIds: new Set(),
      };
      dots.set(key, dot);
    }
    dot.approximate = dot.approximate && location.approximate;
    dot.events.push({event, location});
    event.indiIds.forEach((id) => dot?.indiIds.add(id));
  });
  // Larger dots first, so that smaller ones are drawn on top of them.
  return [...dots.values()].sort((a, b) => b.events.length - a.events.length);
}

/** Places that are listed in the panel. */
function summarizePlaces(
  events: PlaceEvent[],
  resolutions: Resolution[],
): PlaceSummary[] {
  const places = new Map<string, PlaceSummary>();
  events.forEach(({place}, i) => {
    const existing = places.get(place);
    if (existing) {
      existing.count++;
      return;
    }
    const resolution = resolutions[i];
    if (!isLocated(resolution)) {
      places.set(place, {place, count: 1, status: resolution.unresolved});
    } else if (resolution.source === 'manual') {
      places.set(place, {place, count: 1, status: 'manual'});
    } else if (resolution.approximate) {
      places.set(place, {
        place,
        count: 1,
        status: 'approximate',
        matched: resolution.matched,
        ambiguous: resolution.ambiguous,
      });
    }
  });
  return [...places.values()].sort(
    (a, b) => b.count - a.count || a.place.localeCompare(b.place),
  );
}

/** Points of a slightly curved line, the same shape at all zoom levels. */
function curve(from: Coords, to: Coords): L.LatLng[] {
  const projection = L.CRS.EPSG3857;
  const a = projection.project(L.latLng(from.lat, from.lng));
  const b = projection.project(L.latLng(to.lat, to.lng));
  const control = L.point(
    (a.x + b.x) / 2 - (b.y - a.y) * 0.12,
    (a.y + b.y) / 2 + (b.x - a.x) * 0.12,
  );
  const steps = 24;
  return Array.from({length: steps + 1}, (_, i) => {
    const t = i / steps;
    const point = a
      .multiplyBy((1 - t) ** 2)
      .add(control.multiplyBy(2 * t * (1 - t)))
      .add(b.multiplyBy(t ** 2));
    return projection.unproject(point);
  });
}

function fit(map: L.Map, points: Coords[]) {
  if (!points.length) {
    map.setView(WORLD_CENTER, 2);
    return;
  }
  map.fitBounds(
    L.latLngBounds(points.map(({lat, lng}) => L.latLng(lat, lng))),
    {maxZoom: 11, padding: [40, 40]},
  );
}

export default function FamilyMap(props: Props) {
  const {data, selection, onSelection, onFirstRender} = props;
  const intl = useIntl();
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map>();
  const [list, setList] = useState<{index?: PlaceIndex; failed?: boolean}>();
  const [manual, setManual] = useState(loadManualPlaces);
  const [showLines, setShowLines] = useState(true);
  const [part, setPart] = useState<TreePart>('all');
  const [generationLimit, setGenerationLimit] = useState<number>();
  const [placing, setPlacing] = useState<string>();
  // A new object on every click, so that the popup is reopened even when the
  // same dot is clicked again.
  const [opened, setOpened] = useState<{key: string}>();
  const [popupElement] = useState(() => document.createElement('div'));

  const markersRef = useRef(
    new Map<string, {marker: L.CircleMarker; dot: Dot}>(),
  );
  const popupRef = useRef<L.Popup>(undefined);
  const lineRendererRef = useRef<L.Canvas>(undefined);
  const placingRef = useRef(placing);
  placingRef.current = placing;
  const fittedMapRef = useRef<L.Map>(undefined);
  const fittedFilterRef = useRef('');
  const firstRenderDoneRef = useRef(false);

  const events = useMemo(() => collectPlaceEvents(data.gedcom), [data]);
  const resolutions = useMemo(
    () => list && resolvePlaces(events, list.index, manual),
    [events, list, manual],
  );

  // Places are looked up using the whole tree, so that they do not move when
  // the filter is changed. Only the result is filtered.
  const maxGenerations = hasGenerations(part) ? generationLimit : undefined;
  const people = useMemo(
    () => peopleInPart(data.chartData, selection.id, part),
    [data, selection.id, part],
  );
  const visible = useMemo(
    () =>
      resolutions && filterEvents(events, resolutions, people, maxGenerations),
    [events, resolutions, people, maxGenerations],
  );
  const dots = useMemo(
    () => (visible ? groupDots(visible.events, visible.resolutions) : []),
    [visible],
  );
  const summaries = useMemo(
    () => (visible ? summarizePlaces(visible.events, visible.resolutions) : []),
    [visible],
  );
  /** Identifies the shown part of the tree. */
  const filterKey =
    part === 'all' ? '' : [part, maxGenerations, selection.id].join();
  const deepest = [...(people?.values() || [])].reduce(
    (a, b) => Math.max(a, b),
    0,
  );
  const birthplaces = useMemo(
    () =>
      resolutions
        ? birthCoordinates(events, resolutions)
        : new Map<string, Coords>(),
    [events, resolutions],
  );
  const lines = useMemo<AncestorLine[]>(
    () =>
      part === 'descendants'
        ? []
        : computeAncestorLines(data.chartData, selection.id, birthplaces, {
            side: ancestorSide(part),
            maxGenerations: part === 'close' ? 1 : maxGenerations,
          }),
    [data, selection.id, birthplaces, part, maxGenerations],
  );
  const generations = useMemo(
    () =>
      [
        ...new Set(
          lines.map((line) =>
            Math.min(line.generation, GENERATION_COLORS.length),
          ),
        ),
      ].sort((a, b) => a - b),
    [lines],
  );

  useEffect(() => {
    let active = true;
    loadPlaceIndex().then(
      (index) => active && setList({index}),
      () => active && setList({failed: true}),
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const newMap = L.map(container, {
      preferCanvas: true,
      worldCopyJump: true,
    }).setView(WORLD_CENTER, 2);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        `&copy; ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}` +
        ` contributors | Places: ${link('https://www.geonames.org/', 'GeoNames')}` +
        ` (${link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')})`,
    }).addTo(newMap);
    // Leaflet's own link would navigate away from the application.
    newMap.attributionControl.setPrefix(false);
    // Lines are drawn below the dots, which are in the overlay pane (400).
    newMap.createPane('lines').style.zIndex = '390';
    // Kept as long as the map: Leaflet fails if a renderer is removed while a
    // redraw is pending, which happens when lines change during a zoom.
    lineRendererRef.current = L.canvas({pane: 'lines'});
    const popup = L.popup({minWidth: 240, maxWidth: 300}).setContent(
      popupElement,
    );
    popupRef.current = popup;
    newMap.on('popupclose', () => setOpened(undefined));
    newMap.on('click', (event: L.LeafletMouseEvent) => {
      const place = placingRef.current;
      if (place === undefined) {
        return;
      }
      placingRef.current = undefined;
      const {lat, lng} = event.latlng.wrap();
      setPlacing(undefined);
      setManual((old) => {
        const result = new Map(old).set(place, {
          lat: Math.max(-90, Math.min(90, lat)),
          lng,
        });
        saveManualPlaces(result);
        return result;
      });
    });

    const observer = new ResizeObserver(() => newMap.invalidateSize());
    observer.observe(container);
    setMap(newMap);
    return () => {
      observer.disconnect();
      newMap.off();
      newMap.remove();
      setMap(undefined);
    };
  }, [popupElement]);

  // Dots.
  useEffect(() => {
    if (!map) {
      return;
    }
    const layer = L.layerGroup().addTo(map);
    const markers = markersRef.current;
    for (const dot of dots) {
      const marker = L.circleMarker([dot.lat, dot.lng], {
        radius: Math.min(22, 6 + 2 * (Math.sqrt(dot.events.length) - 1)),
      });
      // A DOM node, because Leaflet treats strings as HTML.
      const tooltip = document.createElement('span');
      tooltip.textContent = [
        ...new Set(dot.events.map(({event}) => event.place)),
      ].join(' · ');
      marker.bindTooltip(tooltip);
      marker.on('click', () => {
        if (placingRef.current === undefined) {
          setOpened({key: dot.key});
        }
      });
      marker.addTo(layer);
      markers.set(dot.key, {marker, dot});
    }
    return () => {
      markers.clear();
      layer.remove();
    };
  }, [map, dots]);

  // Dot styles, which depend on the selected person.
  useEffect(() => {
    for (const {marker, dot} of markersRef.current.values()) {
      const selected = dot.indiIds.has(selection.id);
      const color = selected ? SELECTED_COLOR : DOT_COLOR;
      marker.setStyle({
        color: dot.approximate ? color : '#ffffff',
        weight: dot.approximate ? 2 : 1.5,
        dashArray: dot.approximate ? '3 4' : '',
        fillColor: color,
        fillOpacity: dot.approximate ? 0.2 : 0.85,
      });
      if (selected) {
        marker.bringToFront();
      }
    }
  }, [map, dots, selection.id]);

  // Ancestor lines.
  useEffect(() => {
    if (!map || !showLines) {
      return;
    }
    const renderer = lineRendererRef.current;
    const layer = L.layerGroup().addTo(map);
    // Closer generations are drawn last, on top.
    for (const line of [...lines].sort((a, b) => b.generation - a.generation)) {
      const points = curve(line.from, line.to);
      const options = {renderer, interactive: false};
      L.polyline(points, {
        ...options,
        color: '#ffffff',
        weight: 6,
        opacity: 0.8,
      }).addTo(layer);
      L.polyline(points, {
        ...options,
        color: generationColor(line.generation),
        weight: 2.5,
        opacity: 1,
        dashArray: line.gap ? '6 7' : undefined,
      }).addTo(layer);
    }
    return () => {
      layer.remove();
    };
  }, [map, lines, showLines]);

  // Initial view and notification.
  useEffect(() => {
    if (!map || !resolutions) {
      return;
    }
    if (fittedMapRef.current !== map) {
      fittedMapRef.current = map;
      map.invalidateSize();
      fit(map, dots);
    } else if (fittedFilterRef.current !== filterKey && dots.length) {
      fit(map, dots);
    }
    fittedFilterRef.current = filterKey;
    if (!firstRenderDoneRef.current) {
      firstRenderDoneRef.current = true;
      onFirstRender?.();
    }
  }, [map, resolutions, dots, filterKey, onFirstRender]);

  // Close the popup when its dot has been filtered out.
  useEffect(() => {
    if (opened && !dots.some((dot) => dot.key === opened.key)) {
      setOpened(undefined);
    }
  }, [opened, dots]);

  const popupData = useMemo((): PopupData | undefined => {
    const dot = opened && dots.find((dot) => dot.key === opened.key);
    if (!dot) {
      return undefined;
    }
    const approximate = new Map<string, Located>();
    for (const {event, location} of dot.events) {
      if (location.approximate) {
        approximate.set(event.place, location);
      }
    }
    const people = dot.events.flatMap(({event}) => {
      const date = event.date ? parseGedcomDate(event.date) : undefined;
      const year = date?.date?.year || date?.dateRange?.from?.year;
      const tag = event.tag === 'EVEN' && event.type ? event.type : event.tag;
      return event.indiIds.map((id) => {
        const indi = data.gedcom.indis[id];
        return {id, name: (indi && getName(indi)) || id, tag, year};
      });
    });
    people.sort(
      (a, b) =>
        (a.year || Infinity) - (b.year || Infinity) ||
        a.name.localeCompare(b.name),
    );
    return {
      places: [...new Set(dot.events.map(({event}) => event.place))],
      approximate: [...approximate].map(([place, {matched, ambiguous}]) => ({
        place,
        matched,
        ambiguous,
      })),
      people,
    };
  }, [opened, dots, data]);

  // Runs after the popup contents have been rendered into the portal.
  useLayoutEffect(() => {
    const popup = popupRef.current;
    const entry = opened && markersRef.current.get(opened.key);
    if (!map || !popup) {
      return;
    }
    if (entry) {
      popup.setLatLng(entry.marker.getLatLng()).openOn(map);
      popup.update();
    } else {
      map.closePopup(popup);
    }
  }, [map, opened]);

  useEffect(() => {
    if (placing === undefined) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPlacing(undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [placing]);

  function startPlacing(place: string) {
    setOpened(undefined);
    setPlacing(place);
  }

  function removePlace(place: string) {
    const result = new Map(manual);
    result.delete(place);
    saveManualPlaces(result);
    setManual(result);
  }

  function fitAncestors() {
    if (!map) {
      return;
    }
    const points = lines.flatMap((line) => [line.from, line.to]);
    const own = birthplaces.get(selection.id);
    if (own) {
      points.push(own);
    }
    if (points.length) {
      fit(map, points);
    }
  }

  const partOptions: {value: TreePart; label: string}[] = [
    {
      value: 'all',
      label: intl.formatMessage({
        id: 'map.filter_all',
        defaultMessage: 'Show: everyone',
      }),
    },
    {
      value: 'ancestors',
      label: intl.formatMessage({
        id: 'map.filter_ancestors',
        defaultMessage: 'Show: ancestors',
      }),
    },
    {
      value: 'father',
      label: intl.formatMessage({
        id: 'map.filter_father',
        defaultMessage: 'Show: father’s side',
      }),
    },
    {
      value: 'mother',
      label: intl.formatMessage({
        id: 'map.filter_mother',
        defaultMessage: 'Show: mother’s side',
      }),
    },
    {
      value: 'descendants',
      label: intl.formatMessage({
        id: 'map.filter_descendants',
        defaultMessage: 'Show: descendants',
      }),
    },
    {
      value: 'close',
      label: intl.formatMessage({
        id: 'map.filter_close',
        defaultMessage: 'Show: close family',
      }),
    },
  ];
  // The chosen limit stays available for people with fewer generations.
  const generationOptions = [
    {
      value: '',
      label: intl.formatMessage({
        id: 'map.filter_no_limit',
        defaultMessage: 'All generations',
      }),
    },
    ...Array.from(
      {length: Math.max(deepest, generationLimit || 0)},
      (_, i) => ({
        value: String(i + 1),
        label: intl.formatMessage(
          {
            id: 'map.filter_limit',
            defaultMessage:
              '{count, plural, one {# generation} other {# generations}}',
          },
          {count: i + 1},
        ),
      }),
    ),
  ];

  return (
    <div
      className={
        placing === undefined ? 'family-map' : 'family-map family-map-placing'
      }
    >
      <div
        ref={containerRef}
        className="family-map-container"
        aria-label={intl.formatMessage({
          id: 'map.label',
          defaultMessage: 'Map of places',
        })}
      />
      {popupData
        ? createPortal(
            <PlacePopup
              {...popupData}
              onSelect={(id) => onSelection({id, generation: 0})}
            />,
            popupElement,
          )
        : null}

      <div className="map-controls">
        <Paper shadow="sm" withBorder className="map-toolbar">
          <NativeSelect
            size="xs"
            aria-label={intl.formatMessage({
              id: 'map.filter',
              defaultMessage: 'People shown on the map',
            })}
            value={part}
            onChange={(event) => setPart(event.currentTarget.value as TreePart)}
            data={partOptions}
          />
          {hasGenerations(part) ? (
            <NativeSelect
              size="xs"
              aria-label={intl.formatMessage({
                id: 'map.filter_generations',
                defaultMessage: 'Number of generations',
              })}
              value={generationLimit ?? ''}
              onChange={(event) =>
                setGenerationLimit(
                  Number(event.currentTarget.value) || undefined,
                )
              }
              data={generationOptions}
            />
          ) : null}
          <Button
            size="xs"
            variant="default"
            onClick={() => map && fit(map, dots)}
          >
            <FormattedMessage id="map.fit_all" defaultMessage="Fit all" />
          </Button>
          {part === 'all' ? (
            <Button size="xs" variant="default" onClick={fitAncestors}>
              <FormattedMessage
                id="map.fit_ancestors"
                defaultMessage="Fit ancestors"
              />
            </Button>
          ) : null}
          <Checkbox
            size="xs"
            disabled={part === 'descendants'}
            checked={showLines && part !== 'descendants'}
            onChange={(event) => setShowLines(event.currentTarget.checked)}
            label={
              <FormattedMessage
                id="map.show_lines"
                defaultMessage="Ancestor lines"
              />
            }
          />
        </Paper>
        {!list ? (
          <Paper withBorder className="map-message" role="status">
            <FormattedMessage
              id="map.loading"
              defaultMessage="Loading place list…"
            />
          </Paper>
        ) : null}
        {list?.failed ? (
          <Paper withBorder className="map-message map-error" role="alert">
            <FormattedMessage
              id="map.load_failed"
              defaultMessage="The place list could not be loaded. Only places with coordinates are shown."
            />
          </Paper>
        ) : null}
        {visible && part !== 'all' && !dots.length ? (
          <Paper withBorder className="map-message" role="status">
            <FormattedMessage
              id="map.filter_empty"
              defaultMessage="No places on the map for these people."
            />
          </Paper>
        ) : null}
        {summaries.length ? (
          <UnmappedPanel
            places={summaries}
            onPlace={startPlacing}
            onRemove={removePlace}
          />
        ) : null}
      </div>

      <MapKey
        generations={
          showLines
            ? generations.map((generation) => ({
                generation,
                color: generationColor(generation),
                last: generation === GENERATION_COLORS.length,
              }))
            : []
        }
        dotColor={DOT_COLOR}
        selectedColor={SELECTED_COLOR}
      />

      {placing !== undefined ? (
        <Paper shadow="md" withBorder className="map-hint" role="status">
          <FormattedMessage
            id="map.placing_hint"
            defaultMessage="Click the map to place “{place}”. Press Esc to cancel."
            values={{place: placing}}
          />{' '}
          <Button
            size="compact-xs"
            variant="default"
            onClick={() => setPlacing(undefined)}
          >
            <FormattedMessage id="map.cancel" defaultMessage="Cancel" />
          </Button>
        </Paper>
      ) : null}
    </div>
  );
}
