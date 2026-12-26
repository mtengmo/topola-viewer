import {FormattedMessage} from 'react-intl';
import {TranslatedTag} from '../sidepanel/details/translated-tag';

export interface PopupPerson {
  id: string;
  name: string;
  tag: string;
  year?: number;
}

export interface PopupData {
  /** Place names as written in the GEDCOM file. */
  places: string[];
  /** Places that are shown at an approximate location. */
  approximate: {place: string; matched: string; ambiguous?: boolean}[];
  people: PopupPerson[];
}

interface Props extends PopupData {
  onSelect: (id: string) => void;
}

/** Contents of the popup of a dot on the map. */
export function PlacePopup(props: Props) {
  return (
    <div className="map-popup">
      {props.places.map((place) => (
        <div key={place} className="map-popup-place">
          {place}
        </div>
      ))}
      {props.approximate.map(({place, matched, ambiguous}) => (
        <div key={place} className="map-note">
          {props.places.length > 1 ? `${place}: ` : null}
          <FormattedMessage
            id="map.shown_at"
            defaultMessage="Shown at {place}"
            values={{place: matched}}
          />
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
      ))}
      <ul className="map-popup-people">
        {props.people.map((person, i) => (
          <li key={i}>
            <button type="button" onClick={() => props.onSelect(person.id)}>
              {person.name}
            </button>{' '}
            <span className="map-note">
              <TranslatedTag tag={person.tag} />
              {person.year !== undefined ? ` ${person.year}` : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
