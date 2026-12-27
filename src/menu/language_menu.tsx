import {Menu} from '@mantine/core';
import {IconCheck, IconLanguage} from '@tabler/icons-react';
import {useIntl} from 'react-intl';
import {useLocation, useNavigate} from 'react-router';
import {storeLanguage, SUPPORTED_LANGUAGES} from '../util/locale';
import {getUrlForArgs} from '../util/url_args';

/** The name of a language in that language. */
function languageName(code: string) {
  const name =
    new Intl.DisplayNames([code], {type: 'language'}).of(code) ?? code;
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
}

/** Top bar menu for choosing the language of the user interface. */
export function LanguageMenu() {
  const intl = useIntl();
  const navigate = useNavigate();
  const location = useLocation();

  function select(lang: string) {
    storeLanguage(lang);
    // The URL parameter takes precedence, so it has to be updated as well.
    navigate(getUrlForArgs(location, {lang}), {replace: true});
  }

  return (
    <Menu shadow="md" width={200} position="bottom-end">
      <Menu.Target>
        <div
          role="button"
          tabIndex={0}
          className="topbar-item"
          aria-label={intl.formatMessage({
            id: 'menu.language',
            defaultMessage: 'Language',
          })}
        >
          <IconLanguage size={18} />
          <span style={{marginLeft: 6}}>{intl.locale.toUpperCase()}</span>
        </div>
      </Menu.Target>
      <Menu.Dropdown mah="70vh" style={{overflowY: 'auto'}}>
        {[...SUPPORTED_LANGUAGES].sort().map((code) => (
          <Menu.Item
            key={code}
            lang={code}
            onClick={() => select(code)}
            rightSection={code === intl.locale ? <IconCheck size={16} /> : null}
          >
            {languageName(code)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
