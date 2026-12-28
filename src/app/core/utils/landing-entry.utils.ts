import { SupportedLocale, mapLocaleTag } from '../services/translation.service';

/**
 * What the page knows about its own load, before anything of the app has
 * started. `hosted` is whether this build is served beside the introduction
 * at all: the production build is, a development or emulator serve is not.
 * `storedKeys` reads the names in local storage and may throw, as a browser
 * that refuses storage does.
 */
export interface Arrival {
  hosted: boolean;
  pathname: string;
  search: string;
  languages: readonly string[];
  standalone: boolean;
  native: boolean;
  storedKeys: () => readonly string[];
}

const FOLDER: Record<SupportedLocale, string> = { en: '', ja: 'ja/', tc: 'zh-hant/' };

/** The address of the introduction written in a language the app speaks. */
export function introductionPath(locale: SupportedLocale): string {
  return `/welcome/${FOLDER[locale]}`;
}

/** The key Firebase Auth keeps a signed-in user under, on the web, in local storage. */
const SIGN_IN_KEY = /^firebase:authUser:/;

const CAMPAIGN_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const CAMPAIGN_VALUE_LIMIT = 100;

/**
 * The address of the introduction this load should be sent to, or null to
 * start the app. Only a browser tab at the bare address with no sign-in is
 * sent: the installed app and the native app open on the app, a deep link
 * goes where it points, and a signed-in browser goes to its dashboard. A
 * browser whose storage cannot be read is left alone, since nothing can say
 * it is signed out.
 *
 * The page is the one in the first of the browser's languages the app
 * speaks, by the mapping the app's own first run uses, and English
 * otherwise. Of the query only the campaign parameters are carried, so a
 * link from a newsletter is still counted as one and nothing else a link
 * held reaches the address the introduction is measured under.
 */
export function landingEntry(arrival: Arrival): string | null {
  if (!arrival.hosted || arrival.native || arrival.standalone) return null;
  if (arrival.pathname !== '/') return null;
  try {
    if (arrival.storedKeys().some(key => SIGN_IN_KEY.test(key))) return null;
  } catch {
    return null;
  }
  const locale = arrival.languages.map(mapLocaleTag).find(mapped => mapped !== null) ?? 'en';
  const given = new URLSearchParams(arrival.search);
  const carried = new URLSearchParams();
  for (const key of CAMPAIGN_KEYS) {
    const value = given.get(key);
    if (value !== null && value.length <= CAMPAIGN_VALUE_LIMIT) carried.set(key, value);
  }
  const query = carried.toString();
  return `${introductionPath(locale)}${query ? `?${query}` : ''}`;
}
