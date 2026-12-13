/**
 * The language list, on the select screen (beside 🌐) and in the settings panel: each locale under
 * its own name; picking another calls `onLocale`, which stores the pick and reloads the page
 * (src/app/v3/main.ts).
 */

import { LOCALE_NAMES, LOCALES, t } from '../../i18n';
import type { Locale } from '../../i18n';
import { el } from '../style';

export function languageSelect(
  doc: Document,
  locale: Locale,
  onLocale: (locale: Locale) => void,
): HTMLSelectElement {
  const select = el(doc, 'select', 'bc-game-select-lang-list');
  select.setAttribute('aria-label', t('select.language'));
  for (const id of LOCALES) {
    const option = el(doc, 'option', '', LOCALE_NAMES[id]);
    option.value = id;
    option.lang = id;
    option.selected = id === locale;
    select.append(option);
  }
  select.addEventListener('change', () => {
    const picked = LOCALES.find((id) => id === select.value);
    if (picked !== undefined && picked !== locale) onLocale(picked);
  });
  return select;
}
