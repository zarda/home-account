# 233. One word for one thing in tc and ja

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #581

Reference documentation lives in [../i18n.md](../i18n.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

The tc catalog addresses the reader one way, 你, and names a category one
way, 類別, beside the one word for an AI provider, 供應商, that it already
used. The ja catalog names its remembered tags as it names its remembered
categories, 記憶した. A spec reads every value of both catalogs and fails a
value that says any of these things the other way. The finding is draft
F18 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

Follows
[0209](0209-a-missing-provider-has-its-own-failure-type-the-provider-marks-hold-3-to-1-in-dark-and-tc-names-the-provider-once.md),
which settled the provider's word and left the rest of #581 to the owner.

## Context

In the tc catalog as merged in 26.11.187, of 1,956 strings, 您 stood in 65
and 你 in 41, 21 of them under `household`; 類別 in 77 and 分類 in 20,
`common.category` among the 分類. Read in a browser against the emulators
at 320px, light, tc, text size 1.3, Settings showed *管理您的偏好設定和帳戶*
(`settings.subtitle`) and *您帳戶的登入紀錄* beside
*帳單即將到期或預算接近上限時通知你*, and the household's member list marked
the reader's own row *你*. Settings' card read *類別管理* and Reports' tab
*類別*, while `/data`'s rows read *分類* and *分類記憶*. The provider read
three ways until 0209.

In ja, `aiPage.categoryMemoryTitle`, `…ClearLabel` and `…Cleared` said
記憶したカテゴリ, and `aiPage.tagMemoryTitle`, `…ClearLabel` and `…Cleared`
said 記憶されたタグ, on two cards side by side on `/ai`, in their titles,
their clear buttons' names and their cleared notices. Backup restore's
`settings.confirmRestoreMessage` already said 記憶したタグ.

#581 asked the owner to pick one form of address and one word each for a
category and the provider in tc, and one form for ja's remembered categories
and tags, and for the catalogs to follow in one commit.

## Decision

The owner chose on 2026-12-11.

| Catalog | One thing | The word | The rule |
|---|---|---|---|
| tc | the reader | **你** | 你 everywhere; 您 nowhere. The household pages already said 你. 75 values changed. |
| tc | a category, the noun | **類別** | 類別 for the noun, `common.category` among them; 17 values changed. 分類 stays where it is the verb *to categorise*, and inside 未分類 (*Uncategorized*). |
| tc | an AI provider | **供應商** | Unchanged here: every tc string has said 供應商 since 0209. |
| ja | a remembered thing | **記憶した** | The tag card's three strings take 記憶したタグ, as the category card and restore's confirmation say; 3 values changed. The counts' 記憶している (`aiPage.categoryMemoryCount`, `aiPage.tagMemoryCount`, 記憶している店舗数) is the same verb and stays. |

### The four tc keys that keep 分類

| Key | tc | en | Why |
|---|---|---|---|
| `settings.deleteCategoryConfirm` | …使用此類別的交易將被移至「未分類」。 | …will be moved to "Uncategorized". | 未分類 is the name of the uncategorised bucket; the noun before it reads 類別 |
| `settings.categorizationProvider` | 分類建議 | Categorization | the act of categorising |
| `import.featureAutoCategory` | 自動分類 | Auto-categorization | the act of categorising |
| `import.categorizingTransactions` | 分類交易中 | Categorizing transactions… | the act of categorising |

The catalogs changed in one commit, with the specs that pinned a changed
word: `ai-settings-page.component.spec.ts`, `insights-tab.component.spec.ts`,
`load-failed.component.spec.ts` and
`transaction-preview-table.component.spec.ts`.

### Where it is held

- **`src/app/core/services/catalog-words.spec.ts`**, describe *catalog words
  (#581)*, which reads every value of `tc.json` and `ja.json`, plural
  members included:
  - *addresses the reader in tc as 你 only, because 您 and 你 side by side
    read as two voices*: no tc value holds 您;
  - *names a category in tc as 類別, keeping 分類 only for the verb to
    categorise and inside 未分類*: no tc value outside the four keys above
    holds 分類;
  - *still holds 分類 at* each of the four keys, *so the allowlist cannot
    rot*, and *says 未分類 where the uncategorised bucket is named, never
    未類別*;
  - *writes no remembered thing in ja in the passive 記憶された, because the
    cards say 記憶した*, and *says 記憶した at* each of the two cards' three
    keys and `settings.confirmRestoreMessage`.
- **`translation-keys.spec.ts`**, *names an AI provider one way in tc:
  供應商, never 服務商 or 服務供應商*: no tc value holds either of the other
  two words, and at least eleven name the provider 供應商. It is 0209's
  check, unchanged.

## What was rejected

- **您 throughout tc.** It held more values when this change began, 75
  against 43 for 你, but every value under `household` that addressed the
  reader already said 你. The owner chose 你.
- **分類 for the noun.** `common.category` said 分類, but when this change
  began 類別 stood in 79 values against 21, and Settings' category card and
  Reports' tab already said 類別. 分類 keeps its verb sense, so 自動分類 and 分類交易中 still read
  as they did.
- **記憶されたタグ for both cards.** The passive would have changed the
  category card's three strings and restore's confirmation, four values, to
  spare the tag card's three, and the counts beside them use the active verb.

## Consequences

- A tc reader is addressed one way on every screen, and a category is
  named one way on Settings, Reports, `/data` and `/ai`.
- ja's two memory cards name what they hold in one form, in their titles,
  their clear buttons' names and their cleared notices, as restore's
  confirmation does.
- A new tc string with 您, or with 分類 outside the four keys, fails
  `catalog-words.spec.ts`; a fifth verb sense of 分類 is added to its
  allowlist with the string.
- [Journey 165](../e2e.md#165-tc-and-ja-words) walks the tc and ja pages
  in a browser.

## Departures from the issue and the plan

- **The provider's word is not changed here.** #581 asked for it; 0209
  settled it, and this record leaves its spec as it was.

## What the browser runs found

Two readings on 2026-12-11 against the emulators
([journey 165](../e2e.md#165-tc-and-ja-words)), each with two probes. In
tc, over twelve routes, every text node and every `aria-label`,
`placeholder` and `title`: no 您 anywhere, 分類 only in *自動分類*, the
verb, and 你 and 類別 present (on Settings in nine and five text nodes). In
ja on `/ai`: the two cards' titles *記憶したカテゴリ* and *記憶したタグ*,
their counts *記憶している店舗数*, and the clear buttons named
*記憶したカテゴリをすべて忘れる* and *記憶したタグをすべて忘れる*; `/data`'s rows
read *カテゴリの記憶* and *タグの記憶*; and, in the first reading, restore's
confirmation read
*…記憶したカテゴリ 0 件、記憶したタグ 0 件、インポート履歴 0 件を復元します。…*.
No defect was met.

## Known gaps

- **Older words stay where they were read.** Earlier records and the audit
  ledger quote 您, the noun 分類 and 記憶されたタグ as they stood when read,
  and are not rewritten.
- **A sample of model output keeps 您.** `llm-text.utils.spec.ts` holds a
  Traditional Chinese sentence with 您 as a model would write it; it is not
  catalog copy, and the catalog spec does not read it.
- **The spec reads words, not senses.** It allows 分類 by key, so a new
  string that uses 分類 as a noun under one of the four keys would pass.
