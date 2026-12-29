# The introduction (`/welcome/`)

A visitor who is not signed in is shown a page that says what the app
does, before the sign-in card: four short use cases with real screenshots,
then what the app does not do. It is three static pages, in English,
Japanese and Traditional Chinese, served by Hosting beside the app. Why it
is built this way is
[ADR 0304](ADR/0304-a-visitor-who-is-not-signed-in-is-shown-an-introduction-three-static-pages-beside-the-app.md);
how it is measured is
[ADR 0305](ADR/0305-the-introduction-is-measured-in-the-background-and-a-browser-that-opts-out-is-counted-apart.md)
and [analytics.md](analytics.md#the-introduction).

## Addresses

| Address | Page |
|---|---|
| `/welcome/` | English, and the `x-default` for any other language |
| `/welcome/ja/` | Japanese |
| `/welcome/zh-hant/` | Traditional Chinese |
| `/robots.txt`, `/sitemap.xml` | The crawler's two files; the sitemap lists the three pages |

Each page names the other two with `hreflang` links and in its own
language links, and carries its own canonical address, Open Graph tags, a
1200 by 630 social image and a `SoftwareApplication` block of structured
data.

## Who is sent there

`main.ts` asks `landingEntry()` (`src/app/core/utils/landing-entry.utils.ts`)
before the app starts. A browser is sent to the introduction only when
every line holds:

- the build is a hosted production build (`environment.production`);
- the path is exactly `/`;
- the page is a browser tab: not an installed web app, not the native app;
- `localStorage` holds no `firebase:authUser:` key, so no sign-in is stored.

The language is the first of `navigator.languages` the page is written
in: `ja` to Japanese, any `zh` to Traditional Chinese, anything else to
English. Of the arriving query only `utm_source`, `utm_medium`,
`utm_campaign`, `utm_term` and `utm_content` are carried. A deep link such
as `/transactions` is never sent there: it goes to `/login` as before
([routes.md](routes.md#the-introduction)).

The way back in is `/login`, from the page's three sign-in links. The
sign-in card links to the introduction (*What is HomeAccount?*,
`auth.whatIsThis`) on a hosted web build, and the shell's `noscript` block
does too.

## Files

| Path | What it is |
|---|---|
| `landing/template.html` | The one page. A slot is `[[key]]` for a text of the copy, or `[[@name]]` for something the script computes |
| `landing/landing.css` | Its stylesheet: phone first, two columns from 600px, a centred page from 1024px, light and dark by `prefers-color-scheme` |
| `landing/copy/{en,ja,tc}.json` | Every word: headings, paragraphs, alt text, the title and the description |
| `landing/img/{en,ja,tc}/` | The screenshots at two widths, and `social.png` |
| `landing/analytics.js` | The measurement script ([analytics.md](analytics.md#the-introduction)) |
| `landing/robots.txt`, `landing/sitemap.xml` | Copied to the site root |
| `scripts/build-landing.mjs` | Renders the pages into `dist/home-account/browser/` |
| `scripts/check-landing.mjs` | `npm run landing:check` |
| `scripts/check-landing-served.mjs` | `npm run landing:served` |

`npm run build` and `npm run build:prod` run the generator after
`ng build`. It reads the measurement id and the project id from
`src/environments/environment.prod-local.ts`; with no measurement id it
writes no `analytics.js` and no script tag. `build:ios` does not run it.
Any change under `landing/` counts as a web change and deploys with
Hosting ([deploy.md](deploy.md)).

## Changing the words

Edit the three copy files together. The generator refuses a slot with no
text and a text no slot shows, and `landing:check` refuses a key one
language lacks.

The page is written the way the person who built the app would describe
it, and the check holds that:

- no word from its list of sales words (`seamless`, `effortless`,
  `powerful` and the rest, with their Japanese and Chinese counterparts),
  no emoji, no exclamation mark and no dash aside;
- nothing about cookies, consent, measurement or privacy, no footer and
  no link to the repository;
- a title of at most 60 characters and a description of at most 160.

Each sentence names something the app does, and each claim has a source:
the README's feature list, [household.md](household.md) for what a
household sees, [smart-search.md](smart-search.md) for how an answer is computed.
Japanese and Chinese are written for their readers, not translated line
for line.

## The pictures

They are screenshots of the app running on the emulators over fictional
data, never of a real account. `docs/ui-audit/tools/seed-landing.mjs`
writes one account per language (Alex Chen in dollars, 佐藤 美咲 in yen,
陳怡君 in Taiwan dollars), each with about forty entries over two months,
two budgets, a two-person household and a stored search answer.
`docs/ui-audit/tools/capture-landing.mjs` photographs five subjects at a
390px-wide phone screen, twice the density, light theme, and writes each
as WebP at its captured size (`-780`) and at half of it (`-390`), then composes `social.png`.

| Picture | Screen | Size at 780 wide |
|---|---|---|
| `dashboard` | `/dashboard`: the three totals and the spending chart | 780 × 2228 (the page shows it cut under the chart) |
| `receipt` | `/import/file` at its review step, opened by a hand-off in `history.state`, so no provider is called; cut to the card, so narrower than the rest | 712 × 764 |
| `search` | `/search-history`, one stored answer opened | 780 × 798 |
| `budgets` | `/budgets` | 780 × 616 |
| `household` | `/household`, the shared entries | 780 × 1184 |

To retake them, from the repository root:

```bash
npx ng build --configuration emulators
```

```bash
npx firebase emulators:start --only auth,firestore,storage --project demo-home-account
```

```bash
node docs/ui-audit/tools/seed-landing.mjs /tmp/landing-sessions.json
```

```bash
node docs/ui-audit/tools/capture-landing.mjs /tmp/landing-sessions.json
```

The capture serves the emulator build itself on port 4410 and needs the
harness's dependencies ([ui-audit/tools/README.md](ui-audit/tools/README.md))
and `cwebp`. It refuses to write a crop whose subject has outgrown its
height, so a changed screen fails the capture and is not clipped. A size
that changes must be changed in the template too: `landing:check` reads
each file's own width and height and refuses a page that states another.
Nothing in CI retakes the pictures, so a pictured screen that changes
leaves them stale until this is run.

## Checks

| Command | What it holds |
|---|---|
| `npm run landing:check` | The generator's self-test, then the rendered pages: copy parity, one `h1` and no skipped level, each picture's alt text and true size, every named file present, nothing fetched from another origin, the three sign-in links to `/login`, a page under 600 KB with its largest pictures, 4.5:1 for the stylesheet's text colours in light and dark, and the wording rules above |
| `npm run landing:served` | Under the Hosting emulator (port 5050), after a build: the three pages, `/welcome`, `/robots.txt` and `/sitemap.xml` answer as themselves, `/dashboard` and `/login` still answer the app, and `/welcome/xx/` is no page of the introduction |
| `landing-entry.utils.spec.ts` | Who is sent to the page, in which language, with which parameters |
| `landing-analytics.spec.ts` | What the page's script sends and what it never does |
| `landing-tally.smoke.spec.ts` | The tally's rule, on the emulator, with the page's own request |

Both commands run in CI's static lane. The page's files are in the
comment rule's population, and a change under `landing/` never skips the
test lanes.

## After a deploy

Console work no deploy does, listed in
[deploy.md](deploy.md#first-run-checklist): the site verified in Search
Console and the sitemap submitted there, and the Google Analytics entries
for the page's event.

Browser journeys 241 to 243 in [e2e.md](e2e.md) read the page, the entry
and the measurement.
