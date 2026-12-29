# 304. A visitor who is not signed in is shown an introduction: three static pages beside the app

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #711

Reference documentation lives in
[../landing.md](../landing.md),
[../routes.md](../routes.md) and
[../deploy.md](../deploy.md).

A visitor who was not signed in was told nothing about the app. Every
address served the app's shell, the shell sent a signed-out arrival to
`/login`, and that page is a card with a tagline and a Google button. A
person arriving from a search or a shared link could not see what the app
does, and a crawler or a link preview read an empty page: the site had no
`robots.txt`, no sitemap, no social image and no page in Japanese or
Chinese. There is now an introduction at `/welcome/`, in English, Japanese
and Traditional Chinese, and a signed-out arrival at the bare address is
sent to it.

Keeps [0077](0077-merges-deploy-what-they-changed.md): the pages deploy
with Hosting, in the job that already deploys it, and no filter changed.

How the page is measured is
[0305](0305-the-introduction-is-measured-in-the-background-and-a-browser-that-opts-out-is-counted-apart.md)'s.

## Context

The app is a single-page application behind one Hosting rewrite, `**` to
`/index.html`. What a visitor with no account sees is whatever the shell
draws before sign-in, and what a crawler sees is the shell's markup, which
has no words in it. Three things were wanted: something to read before
signing in, a page a search engine and a link preview can read without
running a script, and the same in the three languages the app ships.

## Decision

**Static pages, generated at build time.** `landing/` holds one template,
one stylesheet, three copy files and the pictures.
`scripts/build-landing.mjs` renders them into the build's output, at
`/welcome/` (English, and the `x-default`), `/welcome/ja/` and
`/welcome/zh-hant/`, and copies `robots.txt` and `sitemap.xml` to the site
root. `npm run build` and `npm run build:prod` run it after `ng build`.
Hosting serves a file before it consults a rewrite, so the pages need no
entry in `firebase.json`. `build:ios` calls `ng build` directly and so
carries none of this: the native app has no signed-out visitor to
introduce itself to.

One template and three copy files, not three pages: three hand-kept pages
drift. The script refuses a slot with no text and a text with no slot, so
a language cannot fall behind silently.

**The entry is decided before the app starts.** `landingEntry()`
(`src/app/core/utils/landing-entry.utils.ts`) is a pure function `main.ts`
calls before `bootstrapApplication`. It answers the introduction's address
only when all of these hold: the build is a hosted production build; the
path is exactly `/`; the page is a browser tab, not an installed web app
and not the native app; and `localStorage` holds no `firebase:authUser:`
key, which is where the web build persists a sign-in. Any deep link, any
signed-in browser, the installed app and the native app start the app as
before. The language is the first of the browser's languages the page is
written in, any Chinese going to Traditional Chinese as it does in the
app. Only the `utm_` parameters of the arriving address are carried.
`location.replace` is used, so Back does not return to the bare address
and bounce.

**Two links back.** The sign-in card carries *What is HomeAccount?*, to
the introduction in the card's language, on a hosted web build only. The
shell's `noscript` block carries the same link in English.

**What the page is.** Four use cases, each with a real screenshot of a
fictional account, then what the app does not do. No testimonial, count,
rating or stock picture; no footer and no link to the repository. Its
wording and look are held by `npm run landing:check`
([../landing.md](../landing.md)).

## Alternatives rejected

- **An Angular route.** It would be drawn by script, so a crawler and a
  preview would still read an empty shell, and a visitor would download
  the application to read five paragraphs.
- **Server rendering or prerendering the app.** A new build mode and a new
  class of defect for one page.
- **A redirect or rewrite in `firebase.json`.** Hosting cannot tell a
  signed-in browser from a signed-out one; the sign-in lives in the
  browser's storage.
- **Serving the introduction at `/` itself.** The installed app and every
  bookmark start at `/`.

## Consequences

- The redirect runs when the app's first script runs, so a signed-out
  visitor at the bare address downloads the shell and its first chunks
  before being sent on. A check in the shell's own markup would be
  earlier; it is not built.
- A person who is signed in but whose browser has cleared its storage is
  shown the introduction once, and signs in from it.
- One page ranks mostly for the app's own name. The gain that is certain
  is that a shared link now has a preview and something to read.
- The pictures are taken from the emulators by a script and are not
  retaken by CI: a change to a pictured screen leaves them stale until
  they are retaken ([../landing.md](../landing.md#the-pictures)).
- The site's address is written into the canonical links, the sitemap and
  the social image's address. A custom domain means changing `ORIGIN` in
  the script and the two files.
