/// <reference types="jasmine" />
import type { SupportedLocale } from '../translation.service';
import { catalogTranslator } from './catalog-translator';

/** One of a row's two fields: how to find its `mat-form-field`, and the catalog key its label is written from. */
export interface AmountRowField {
  field: () => HTMLElement | null;
  key: string;
}

/** What a spec reads of a row `_amount-row.scss` lays out. */
export interface AmountRowReading {
  /** Both labels hold their catalog's words, in a box as wide as the words. */
  expectLabelsWhole(locale: SupportedLocale, context: string): void;
  /** The second field stands under the first, the first as wide as the row, both labels whole. */
  expectStacked(locale: SupportedLocale, context: string): void;
  /** The two fields share a top, both labels whole. */
  expectSideBySide(locale: SupportedLocale, context: string): void;
}

/** The `mat-form-field` that holds the control named `control` under `root`, read each time it is asked for. */
export function fieldOfControl(root: () => HTMLElement, control: string): () => HTMLElement | null {
  return () => root().querySelector(`[formcontrolname="${control}"]`)?.closest<HTMLElement>('mat-form-field') ?? null;
}

/** A label's words and its box, in px, or null where the field has no floating label. */
export interface LabelReading {
  words: string;
  boxPx: number;
  wordsPx: number;
}

/** What `field`'s floating label says and how wide its words and its box are. */
export function readLabel(field: HTMLElement | null): LabelReading | null {
  const label = field?.querySelector<HTMLElement>('.mdc-floating-label') ?? null;
  if (!label) return null;
  return { words: label.textContent?.trim() ?? '', boxPx: label.clientWidth, wordsPx: label.scrollWidth };
}

/**
 * A field's floating label says its catalog's words for `key` in `locale`
 * and is not cut: its words are no wider than its box, and the box has a
 * width, so a label that was never laid out does not pass as whole.
 */
export function expectFieldLabelWhole(field: HTMLElement | null, key: string, locale: SupportedLocale, context: string): void {
  const label = readLabel(field);
  expect(label).withContext(`${context}: the label of ${key}`).not.toBeNull();
  if (!label) return;
  expect(label.words)
    .withContext(`${context}: the words of ${key}'s label`)
    .toBe(catalogTranslator(locale, { strict: true })(key));
  expect(label.boxPx).withContext(`${context}: the box of ${key}'s label, px`).toBeGreaterThan(0);
  expect(label.wordsPx)
    .withContext(`${context}: the words of ${key}'s label, px, against its box`)
    .toBeLessThanOrEqual(label.boxPx);
}

/** Where a row's two fields stand, in px, or null where one of them or the row is not drawn. */
export interface AmountRowBoxes {
  /** The second field's top less the first's bottom: zero or more when it stands under it. */
  secondBelowFirstPx: number;
  /** How far the two tops are apart: zero when they share a line. */
  topsApartPx: number;
  firstWidthPx: number;
  rowWidthPx: number;
}

/** The two fields' boxes against each other and against the row, the first field's parent. */
export function readAmountRow(first: HTMLElement | null, second: HTMLElement | null): AmountRowBoxes | null {
  const row = first?.parentElement ?? null;
  if (!first || !second || !row) return null;
  const lead = first.getBoundingClientRect();
  const other = second.getBoundingClientRect();
  return {
    secondBelowFirstPx: other.top - lead.bottom,
    topsApartPx: Math.abs(other.top - lead.top),
    firstWidthPx: lead.width,
    rowWidthPx: row.getBoundingClientRect().width,
  };
}

/**
 * The readings of a row of two fields that `_amount-row.scss` lays side by
 * side where there is room and one under the other where there is not: an
 * amount and its currency in the budget and goal forms, a name over an
 * amount in the goal's purchase list. Each form's spec renders its own
 * dialog and hands the two fields here, so the stacking is read one way in
 * every form (#645).
 *
 * Use it for any row that takes the `amount-row` mixin. The row is the first
 * field's parent. A row with a third member, a remove button for one, reads
 * that member in its own spec beside these.
 */
export function amountRow(first: AmountRowField, second: AmountRowField): AmountRowReading {
  const expectLabelsWhole = (locale: SupportedLocale, context: string): void => {
    expectFieldLabelWhole(first.field(), first.key, locale, context);
    expectFieldLabelWhole(second.field(), second.key, locale, context);
  };
  return {
    expectLabelsWhole,
    expectStacked(locale, context) {
      const boxes = readAmountRow(first.field(), second.field());
      expect(boxes).withContext(`${context}: the row and its two fields`).not.toBeNull();
      if (!boxes) return;
      expect(boxes.secondBelowFirstPx)
        .withContext(`${context}: the second field's top, px, less the first's bottom`)
        .toBeGreaterThanOrEqual(-0.5);
      expect(boxes.firstWidthPx).withContext(`${context}: the first field's width, px, against the row's`).toBeCloseTo(boxes.rowWidthPx, 1);
      expectLabelsWhole(locale, context);
    },
    expectSideBySide(locale, context) {
      const boxes = readAmountRow(first.field(), second.field());
      expect(boxes).withContext(`${context}: the two fields`).not.toBeNull();
      if (!boxes) return;
      expect(boxes.topsApartPx).withContext(`${context}: the second field's top, px, from the first's`).toBeLessThanOrEqual(0.5);
      expectLabelsWhole(locale, context);
    },
  };
}
