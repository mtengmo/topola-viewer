import {renderToStaticMarkup} from 'react-dom/server';
import {IntlProvider} from 'react-intl';
import {describe, expect, it} from 'vitest';
import {parseManualPlaces} from './manual_places';
import {PlacePopup} from './place_popup';

describe('PlacePopup', () => {
  it('escapes text from the GEDCOM file', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const html = renderToStaticMarkup(
      <IntlProvider locale="en">
        <PlacePopup
          places={[evil]}
          approximate={[{place: evil, matched: evil}]}
          people={[{id: 'I1', name: evil, tag: 'BIRT', year: 1900}]}
          onSelect={() => undefined}
        />
      </IntlProvider>,
    );
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).toContain('<button type="button">');
  });
});

describe('parseManualPlaces', () => {
  it('keeps only valid coordinates', () => {
    const json =
      '{"a":[1,2],"b":[91,0],"c":["1",2],"d":null,"__proto__":[3,4]}';
    expect([...parseManualPlaces(json)]).toEqual([
      ['a', {lat: 1, lng: 2}],
      ['__proto__', {lat: 3, lng: 4}],
    ]);
    expect(parseManualPlaces('not json').size).toBe(0);
    expect(parseManualPlaces(null).size).toBe(0);
  });
});
