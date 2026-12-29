/**
 * Counts a visit to the introduction, in the background.
 *
 * A browser that sends no opt-out gets Google Analytics: the tag is appended
 * once the page has finished loading, so it never delays the words or the
 * pictures, with every advertising use denied and the ad signals off, as the
 * app configures it. The page is reported by its origin and path, with the
 * campaign parameters and nothing else of its query. A press of one of the
 * page's sign-in links is reported with which of the three it was.
 *
 * A browser that sends Global Privacy Control or Do Not Track gets no tag
 * and nothing is sent to Google. It is counted instead in the site's own
 * tally: one request that raises today's count for the page's language by
 * one, once a tab, carrying no cookie, no identifier and no referrer.
 *
 * The page works the same when this file is blocked, fails to load or is
 * never served: nothing here draws anything.
 */
(function () {
  var script = document.currentScript;
  if (!script) return;

  var LANGUAGES = ['en', 'ja', 'tc'];
  var PLACEMENTS = ['header', 'hero', 'closing'];
  var CAMPAIGN_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
  var COUNTED = 'welcome.counted';

  var measurementId = script.dataset.measurementId || '';
  var tally = script.dataset.tally || '';
  var lang = script.dataset.lang || '';
  if (LANGUAGES.indexOf(lang) === -1) return;

  var optedOut =
    navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';

  if (optedOut) {
    countApart();
    return;
  }
  if (!/^G-[A-Z0-9]+$/.test(measurementId)) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }

  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  });
  gtag('js', new Date());
  gtag('config', measurementId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: pageAddress(),
  });

  document.addEventListener('click', function (event) {
    var target = event.target;
    var link = target && target.closest ? target.closest('a[data-cta]') : null;
    if (!link) return;
    var placement = link.dataset.cta;
    if (PLACEMENTS.indexOf(placement) === -1) return;
    gtag('event', 'landing_cta', { placement: placement, lang: lang, transport_type: 'beacon' });
  });

  if (document.readyState === 'complete') {
    appendTag();
  } else {
    window.addEventListener('load', appendTag, { once: true });
  }

  function appendTag() {
    var tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
    document.head.appendChild(tag);
  }

  function pageAddress() {
    var given = new URLSearchParams(location.search);
    var kept = new URLSearchParams();
    CAMPAIGN_KEYS.forEach(function (key) {
      var value = given.get(key);
      if (value !== null) kept.set(key, value);
    });
    var query = kept.toString();
    return location.origin + location.pathname + (query ? '?' + query : '');
  }

  function countApart() {
    if (!tally) return;
    try {
      if (sessionStorage.getItem(COUNTED)) return;
      sessionStorage.setItem(COUNTED, '1');
    } catch (refused) {
      return;
    }
    var now = new Date();
    var day = now.getUTCFullYear() + '-' + (now.getUTCMonth() + 1) + '-' + now.getUTCDate();
    var body = {
      writes: [
        {
          update: { name: tally.split('/v1/')[1] + '/landingTally/' + day, fields: {} },
          updateMask: { fieldPaths: [] },
          updateTransforms: [{ fieldPath: lang, increment: { integerValue: '1' } }],
        },
      ],
    };
    fetch(tally + ':commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    }).catch(function () {});
  }
})();
