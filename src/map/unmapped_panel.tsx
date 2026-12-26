import {Button, Paper} from '@mantine/core';
import {IconChevronDown, IconChevronRight} from '@tabler/icons-react';
import {ReactNode, useState} from 'react';
import {FormattedMessage} from 'react-intl';

export interface PlaceSummary {
  place: string;
  /** Number of events at this place. */
  count: number;
  status: 'not_found' | 'country_only' | 'approximate' | 'manual';
  /** Name of the place where an approximate place is shown. */
  matched?: string;
  /** Whether several places have this name. */
  ambiguous?: boolean;
}

interface Props {
  places: PlaceSummary[];
  onPlace: (place: string) => void;
  onRemove: (place: string) => void;
}

/** Lists places that are missing from the map or shown inaccurately. */
export function UnmappedPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const missing = props.places.filter(
    ({status}) => status === 'not_found' || status === 'country_only',
  ).length;
  const approximate = props.places.filter(
    ({status}) => status === 'approximate',
  ).length;

  function section(status: PlaceSummary['status'], title: ReactNode) {
    const places = props.places.filter((place) => place.status === status);
    if (!places.length) {
      return null;
    }
    return (
      <>
        <h4>
          {title} ({places.length})
        </h4>
        <ul>
          {places.map(({place, count, matched, ambiguous}) => (
            <li key={place}>
              <div>{place}</div>
              <div className="map-note">
                <FormattedMessage
                  id="map.event_count"
                  defaultMessage="{count, plural, one {# event} other {# events}}"
                  values={{count}}
                />
                {matched ? (
                  <>
                    {' · '}
                    <FormattedMessage
                      id="map.shown_at"
                      defaultMessage="Shown at {place}"
                      values={{place: matched}}
                    />
                  </>
                ) : null}
                {ambiguous ? (
                  <>
                    {' · '}
                    <FormattedMessage
                      id="map.ambiguous"
                      defaultMessage="several places have this name"
                    />
                  </>
                ) : null}
              </div>
              <Button
                size="compact-xs"
                variant="light"
                onClick={() =>
                  status === 'manual'
                    ? props.onRemove(place)
                    : props.onPlace(place)
                }
              >
                {status === 'manual' ? (
                  <FormattedMessage id="map.remove" defaultMessage="Remove" />
                ) : (
                  <FormattedMessage
                    id="map.place_on_map"
                    defaultMessage="Place on map"
                  />
                )}
              </Button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <Paper shadow="sm" withBorder className="map-panel">
      <button
        type="button"
        className="map-panel-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
        <FormattedMessage
          id="map.not_on_map"
          defaultMessage="{count, plural, one {# place} other {# places}} not on the map"
          values={{count: missing}}
        />
        {approximate ? (
          <>
            {' · '}
            <FormattedMessage
              id="map.approximate_count"
              defaultMessage="{count} approximate"
              values={{count: approximate}}
            />
          </>
        ) : null}
      </button>
      {open ? (
        <div className="map-panel-body">
          {section(
            'not_found',
            <FormattedMessage id="map.not_found" defaultMessage="Not found" />,
          )}
          {section(
            'country_only',
            <FormattedMessage
              id="map.country_only"
              defaultMessage="Only a country or region"
            />,
          )}
          {section(
            'approximate',
            <FormattedMessage
              id="map.approximate"
              defaultMessage="Approximate"
            />,
          )}
          {section(
            'manual',
            <FormattedMessage id="map.manual" defaultMessage="Placed by you" />,
          )}
        </div>
      ) : null}
    </Paper>
  );
}
