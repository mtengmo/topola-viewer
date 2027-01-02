import {CloseButton, Paper} from '@mantine/core';
import {
  IconChevronDown,
  IconChevronRight,
  IconInfoCircle,
} from '@tabler/icons-react';
import {ReactNode, useState} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';

interface Props {
  /** Generations with lines on the map. */
  generations: {generation: number; color: string; last: boolean}[];
  dotColor: string;
  selectedColor: string;
}

function DotSample(props: {color: string; dashed?: boolean; radius?: number}) {
  return (
    <circle
      cx={11}
      cy={10}
      r={props.radius || 6}
      fill={props.color}
      fillOpacity={props.dashed ? 0.2 : 0.85}
      stroke={props.dashed ? props.color : '#ffffff'}
      strokeWidth={props.dashed ? 2 : 1.5}
      strokeDasharray={props.dashed ? '3 3' : undefined}
    />
  );
}

function Entry(props: {sample: ReactNode; children: ReactNode}) {
  return (
    <li>
      <svg width={36} height={20} aria-hidden="true">
        {props.sample}
      </svg>
      <span>{props.children}</span>
    </li>
  );
}

const HIDDEN_KEY = 'topola.map.keyHidden';

function loadHidden() {
  try {
    return localStorage.getItem(HIDDEN_KEY) === 'true';
  } catch (_e) {
    return false;
  }
}

/** Colours of the generations and an explanation of the symbols on the map. */
export function MapKey(props: Props) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(loadHidden);
  const intl = useIntl();
  const lineColor = props.generations[0]?.color || '#1c3fb5';

  function hide(value: boolean) {
    setHidden(value);
    try {
      localStorage.setItem(HIDDEN_KEY, String(value));
    } catch (_e) {
      // Storage may be disabled. The choice is kept for this session.
    }
  }

  if (hidden) {
    return (
      <Paper shadow="sm" withBorder className="map-legend">
        <button
          type="button"
          className="map-key-toggle"
          onClick={() => hide(false)}
        >
          <IconInfoCircle size={16} />
          <FormattedMessage
            id="map.key_show"
            defaultMessage="Show the map key"
          />
        </button>
      </Paper>
    );
  }

  return (
    <Paper shadow="sm" withBorder className="map-legend">
      <CloseButton
        size="sm"
        className="map-key-close"
        aria-label={intl.formatMessage({
          id: 'map.key_close',
          defaultMessage: 'Close the map key',
        })}
        onClick={() => hide(true)}
      />
      {props.generations.length ? (
        <div>
          <FormattedMessage
            id="map.generations"
            defaultMessage="Generations back"
          />
          <br />
          {props.generations.map(({generation, color, last}) => (
            <span key={generation} className="map-legend-item">
              <span className="map-legend-line" style={{background: color}} />
              {generation}
              {last ? '+' : ''}
            </span>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="map-key-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
        <FormattedMessage
          id="map.key"
          defaultMessage="What do the colours mean?"
        />
      </button>
      {open ? (
        <div className="map-key-body">
          <h4>
            <FormattedMessage id="map.key_dots" defaultMessage="Dots" />
          </h4>
          <ul>
            <Entry sample={<DotSample color={props.selectedColor} />}>
              <FormattedMessage
                id="map.key_selected"
                defaultMessage="Something in the selected person’s life happened here"
              />
            </Entry>
            <Entry sample={<DotSample color={props.dotColor} />}>
              <FormattedMessage
                id="map.key_other"
                defaultMessage="Only events of other people in the tree"
              />
            </Entry>
            <Entry
              sample={
                <>
                  <DotSample color={props.dotColor} radius={4} />
                  <g transform="translate(14 0)">
                    <DotSample color={props.dotColor} radius={9} />
                  </g>
                </>
              }
            >
              <FormattedMessage
                id="map.key_size"
                defaultMessage="The bigger the dot, the more events"
              />
            </Entry>
            <Entry sample={<DotSample color={props.dotColor} dashed />}>
              <FormattedMessage
                id="map.key_approximate"
                defaultMessage="Approximate: only the parish or town was found, or several places have the same name"
              />
            </Entry>
          </ul>
          <h4>
            <FormattedMessage
              id="map.key_lines"
              defaultMessage="Lines: ancestors of the selected person"
            />
          </h4>
          <ul>
            <Entry
              sample={
                <line
                  x1={2}
                  x2={32}
                  y1={10}
                  y2={10}
                  stroke={lineColor}
                  strokeWidth={3}
                />
              }
            >
              <FormattedMessage
                id="map.key_line"
                defaultMessage="From a parent’s birthplace to the child’s. The colour is the parent’s generation: 1 is parents, 2 grandparents, 3 great-grandparents."
              />
            </Entry>
            <Entry
              sample={
                <line
                  x1={2}
                  x2={32}
                  y1={10}
                  y2={10}
                  stroke={lineColor}
                  strokeWidth={3}
                  strokeDasharray="6 5"
                />
              }
            >
              <FormattedMessage
                id="map.key_gap"
                defaultMessage="Dashed: someone in between has no known birthplace and was skipped"
              />
            </Entry>
          </ul>
          <p className="map-note">
            <FormattedMessage
              id="map.key_missing"
              defaultMessage="No line is drawn when parent and child were born in the same place. Places that are not on the map are listed at the top right."
            />
          </p>
        </div>
      ) : null}
    </Paper>
  );
}
