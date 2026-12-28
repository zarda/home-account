# 228. A list and a row's name take their separators from the catalog, and a notice names a section by its label

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #579

Reference documentation lives in [../i18n.md](../i18n.md),
[../backup-restore.md](../backup-restore.md),
[../account-deletion.md](../account-deletion.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A list of names is joined by the catalog's `common.listSeparator`, `, ` in
en and `、` in ja and tc, through one helper, `joinList`, with no word before
the last name. The dashboard list row's spoken name, which is an action, an
amount and a share and not a list, is one key, `dashboard.legendRowName`,
which each language punctuates as it punctuates its transaction row's name.
`/data`'s two notices, a partial restore's and an unfinished deletion's,
name each section or step by its label in the reader's language, joined as a
list, where they joined raw ids with an ASCII comma. This record holds the
lists and names of #579; its dates are the next record's.
The finding is draft F16 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

## Context

Read against the emulators at 320px, light, text size 1.3, three places
joined names with a hard-coded `, ` in every language, where ja and tc set
listed names apart with `、`:

- Patterns' recurring card wrote `categoryNames().join(', ')`, read as
  *公共料金, 健康・医療, サブスクリプション* in ja.
- *Pattern history*'s compare put `', '` between the spans of the
  categories that held steady, read as *変化なし： 公共料金, 健康・医療,
  サブスクリプション*.
- `SpendingChartComponent.legendAriaLabel` built
  `${action}, ${amount}, ${share}%`, read as *Board games &
  tabletopの取引を表示, $60.49, 0%* in ja.

Elsewhere the catalogs already punctuated this themselves:
`transactions.share.separator`, which joins a shared row's household names,
is `, ` in en and `、` in ja and tc, and the phone row's name,
`transactions.rowLabel`, is `{{description}}、{{amount}}、{{date}}` in ja and
`{{description}}，{{amount}}，{{date}}` in tc.

Read in the code, `DataManagementComponent` joined the sections a partial
restore skipped, for `settings.backupRestoredPartial`, and the steps an
unfinished deletion failed, for `settings.deleteAccountFailedSteps`, with
`', '`. Both were raw ids, `categories`, `goals`, `appLock`,
`offlineQueue`, so every language read code names, and ja and tc read them
inside their own sentences: *已還原 3 筆記錄，略過 2 筆（categories,
goals）*.

#579 asked for one separator key a catalog, a template key for the legend
row's name, and a catalog name for each section and step.

## Decision

### A list joins by the catalog's separator

`common.listSeparator` is `, ` in en and `、` in ja and tc. `joinList(t,
names)` in `core/utils/list-join.utils.ts` joins by it, taking the caller's
translator as `joinSentences` does; one name stands bare and an empty list is
an empty string. The recurring card's `categoryList` computed and both
`/data` notices call it. The compare, whose names are spans in a template,
puts `'common.listSeparator' | translate` between them.

`transactions.share.separator` keeps its own key. Its values are the same,
and moving its four callers (`row-sharing.service.ts`,
`transaction-list.component.ts`, `household-budget-dialog.component.ts`,
`household-ledger.model.ts`) changes nothing a reader sees.

### A row's name is one key

`dashboard.legendRowName` is `{{action}}, {{amount}}, {{share}}` in en,
`{{action}}、{{amount}}、{{share}}` in ja and `{{action}}，{{amount}}，{{share}}`
in tc, as each language writes `transactions.rowLabel`. The share arrives
whole, its `%` or its under-one words with it, from
[0226](0226-a-share-of-a-total-is-written-one-way-and-a-share-above-nothing-never-reads-0.md).

### A notice names a section by its label

`labelKeyFor(step)` in `core/services/stored-data.service.ts` answers the
catalog key that names a deletion step or a backup section. Every record
kind's step is the kind's own `data.kinds.<id>.label`, which covers all
eleven backup sections and fourteen of the twenty-three steps. The steps that
clear no record kind take words the app already has, and two take new ones:

| Step | Key | en |
|---|---|---|
| `appLock` | `appLock.settingsTitle` | *App Lock* |
| `offlineQueue` | `aiPage.offlineQueue` | *Offline Queue* |
| `shareStash` | `data.steps.shareStash` | *Files shared into the app* (*アプリに共有したファイル*, *分享到應用程式的檔案*) |
| `reminders` | `settings.reminderNotifications` | *Bill and budget reminders* |
| `weeklyRecap` | `recap.title` | *Weekly recap* |
| `household` | `nav.household` | *Household* |
| `userDoc` | `settings.profile` | *Profile* |
| `authUser` | `data.steps.authUser` | *Your sign-in* (*ログイン情報*, *登入帳戶*) |

`reauth` has no label: it is a credentials check, and its failure keeps
its own notice, `settings.deleteAccountReauthFailed`. Both
notices translate each id through `labelKeyFor` and join the words by
`joinList`; the partial restore names each skipped section once. An id with
neither a kind nor a key of its own is answered with itself, which `t()`
shows as it is, so the notice is still shown with that raw id in its list.
A restore's skipped section is typed as a backup section
(`BackupSection` in `backup-restore.service.ts`), so a mistyped one does
not compile; a failed deletion step is a `DeletionStep`.

### Where it is held

- **The helper.** `list-join.utils.spec.ts`: *joins names with the catalog's
  separator* in en, ja and tc *with no word before the last*, a lone name,
  an empty list, and that it asks the translator for the separator and
  nothing else.
- **The lists.** `insight-card.component.spec.ts`, *separates several
  categories as ${locale} writes a list, with no ASCII comma in ja or tc*,
  and `snapshot-compare.component.spec.ts`, *separates the categories that
  held steady as ${locale} writes a list*, each in en, ja and tc.
- **The row's name.** `spending-chart.component.spec.ts`, *joins the legend
  row's action, amount and share as ${l} writes them, with no ASCII comma in
  ja or tc*.
- **The labels.** `stored-data.service.spec.ts`, describe *the words a notice
  uses for a step or a section*: every deletion step but `reauth` and every
  restore section named in en, ja and tc, none by its code name, and no two
  steps by the same words in a language.
- **The notices.** `data-management.component.spec.ts`: *names a partial
  restore's skipped sections* and *names an unfinished deletion's failed
  steps*, each *in ${locale}, joined as ${locale} lists them, and no raw
  id*, through the real catalogs.

`echoTranslation`, the stand-in most specs render against, answers
`common.listSeparator` with en's `, `, since a separator is punctuation, not
words.

## What was rejected

- **`Intl.ListFormat`.** It writes a conjunction before the last name,
  *A, B, and C* in en and *A、B和C* in tc, and the issue asks for none: a
  list of categories is read as a run.
- **Moving `transactions.share.separator` onto the new key.** Four callers
  changed for no difference on screen.

## Consequences

- ja and tc list names with `、`, and the legend row's name reads with `、`
  and `，`. en reads as it did.
- A section or step added to the cascade needs a label: a record kind's
  comes with its `STORED_DATA_KINDS` entry, any other needs a row in the
  table beside it, and `stored-data.service.spec.ts` fails a step that has
  none.
- [Journey 160](../e2e.md#160-lists-and-names) reads the lists, the names
  and the restore notice in a browser.

## Departures from the issue and the plan

None. The record follows the issue's proposed fix. Six steps are named by
keys the app already shows, so a step reads as the page that owns it names
it.

## What the browser runs found

Two readings on 2026-12-11 against the emulators
([journey 160](../e2e.md#160-lists-and-names)). Spending Patterns'
recurring card read *Bills & Utilities, Health & Wellness, Subscriptions*,
*公共料金、健康・医療、サブスクリプション* and *帳單與水電、健康與保健、訂閱服務*;
Pattern history's compare of October and November 2026 read *Unchanged:
Bills & Utilities, Health & Wellness, Subscriptions*,
*変化なし： 公共料金、健康・医療、サブスクリプション* and
*沒有變化： 帳單與水電、健康與保健、訂閱服務*. The legend rows' names were
joined by `, `, `、` and `，`
([journey 158](../e2e.md#158-one-share)). A restore of a backup holding one
transaction the rules refuse and one rule the service refuses gave one
notice in each language: *0 records restored, 2 skipped (Transactions,
Recurring rules)*, *0 件を復元し、2 件をスキップしました（取引、定期ルール）*
and *已還原 0 筆記錄，略過 2 筆（交易、定期規則）*; nothing was stored, both
documents 404 by REST in the second reading. No defect was met. The
failed-deletion notice was not driven.

## Known gaps

- **`transactions.share.separator` stays a second key** with the same
  values. A language that changed one and not the other would list names
  two ways.
- **No gate reads a list joined in code.** A `.join(', ')` in a component
  passes every check; `i18n:check`'s comma-join scan reads templates only.
  *Closed by
  [0314](0314-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-spinner-in-a-wider-set-of-controls-and-an-empty-catch.md):
  `i18n:check` fails a literal comma handed to `.join()`.*
- **A step with no label reads as its raw id.** Only a step listed in the
  hand-written `ExcusedStep` union and missing from its key record is a
  compile error; a new cascade step in neither that union nor
  `STORED_DATA_KINDS` compiles, and its notice names it by its id. As first
  written such an id made `t()` throw inside the notice, so a restore that
  had succeeded reported failure and a failed deletion showed no notice; the
  final review found it before merge. `stored-data.service.spec.ts` walks
  the real cascade in three languages and fails on an id it cannot name,
  *names a step it has no words for by its own id, rather than throwing*
  holds the fallback, and `data-management.component.spec.ts` holds both
  notices with such an id: *still reports a partial restore when a skipped
  section has no words, naming it by its id* and *still shows an unfinished
  deletion's notice when a failed step has no words, naming it by its id*.
- **The failed-deletion notice is held by its spec alone.** Driving it in a
  browser needs a step made to fail.
