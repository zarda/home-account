import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChartDataTableComponent, ChartTableRow } from './chart-data-table.component';
import { ThemeService } from '../../../core/services/theme.service';
import { type SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import {
  AUDIT_SCHEMES,
  accessibleName,
  afterTwoFrames,
  atExtraLarge,
  axeOptions,
  catalogTranslationStub,
  catalogTranslator,
  colourChannels,
  pressKey,
  provideNoMotion,
  runRefusingSkips,
  standOnThePage,
  summarizeViolations,
  textLines,
  withScheme,
} from '../../../core/services/testing';

describe('ChartDataTableComponent', () => {
  const CAPTION = 'Cash-flow Forecast';
  const COLUMNS = ['Date', 'Actual', 'Projected'];
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";

  let fixture: ComponentFixture<ChartDataTableComponent> | null = null;

  /** `count` rows, the first with no projection and the last with no actual. */
  function rowsOf(count: number): ChartTableRow[] {
    return Array.from({ length: count }, (_, i) => ({
      header: `Dec ${i + 1}`,
      cells: [i === count - 1 ? null : `$${i}.00`, i === 0 ? null : `$${i * 2}.00`],
    }));
  }

  /**
   * The table with `rows` and `columns`, in `locale`'s real words, attached to
   * the page in a host `width` wide when one is given, with the face pinned.
   */
  function create(
    {
      locale = 'en',
      rows = rowsOf(3),
      columns = COLUMNS,
      width = null,
    }: { locale?: SupportedLocale; rows?: ChartTableRow[]; columns?: readonly string[]; width?: number | null } = {}
  ): ComponentFixture<ChartDataTableComponent> {
    TestBed.configureTestingModule({
      imports: [ChartDataTableComponent],
      providers: [provideNoMotion(), { provide: TranslationService, useValue: catalogTranslationStub(locale) }],
    });
    fixture = TestBed.createComponent(ChartDataTableComponent);
    fixture.componentRef.setInput('caption', CAPTION);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', rows);
    const host = fixture.nativeElement as HTMLElement;
    if (width !== null) host.style.inlineSize = `${width}px`;
    host.style.fontFamily = FACE;
    for (const token of ['--mat-sys-label-large-font', '--mat-sys-body-medium-font', '--mat-sys-body-large-font']) {
      host.style.setProperty(token, FACE);
    }
    document.body.appendChild(host);
    fixture.detectChanges();
    return fixture;
  }

  const host = (): HTMLElement => fixture!.nativeElement as HTMLElement;
  const button = (): HTMLButtonElement => host().querySelector('button') as HTMLButtonElement;
  const table = (): HTMLTableElement | null => host().querySelector('table');
  const scroller = (): HTMLElement => host().querySelector('.chart-data-table-scroller') as HTMLElement;

  /**
   * How far `control`'s content runs below its box, read with Material's
   * touch target taken out of the layout for the read and put back after.
   * The target is 48px tall, centred on a 40px button and absolutely placed,
   * so it reaches 4px below a one-line button and its scroll height reads 44
   * with no word cut; what is measured here is the words and their padding.
   */
  function overflowBelow(control: HTMLElement): number {
    const target = control.querySelector('.mat-mdc-button-touch-target') as HTMLElement | null;
    const display = target?.style.display ?? '';
    if (target) target.style.display = 'none';
    const below = control.scrollHeight - control.clientHeight;
    if (target) target.style.display = display;
    return below;
  }

  /** Renders a change and runs the scroll region's render hook. */
  function render(): void {
    fixture!.detectChanges();
    TestBed.tick();
  }

  afterEach(() => {
    fixture?.nativeElement.remove();
    fixture = null;
  });

  it('is closed at first: the button controls nothing and there is no table', () => {
    create();

    expect(button().hasAttribute('aria-expanded')).withContext('the words alone say it is closed').toBeFalse();
    expect(button().hasAttribute('aria-controls')).withContext('no aria-controls while there is nothing to control').toBeFalse();
    expect(table()).toBeNull();
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    const t = catalogTranslator(locale, { strict: true });

    for (const [how, press] of [
      ['a click', (el: HTMLButtonElement) => el.click()],
      ['Enter', (el: HTMLButtonElement) => pressKey(el, 'Enter')],
      ['Space', (el: HTMLButtonElement) => pressKey(el, ' ')],
    ] as const) {
      it(`opens on ${how} in ${locale}, its words turning from "${t('common.showAsTable')}" to "${t('common.hideTable')}", and closes again`, () => {
        create({ locale });
        expect(button().textContent?.trim()).toBe(t('common.showAsTable'));

        button().focus();
        press(button());
        render();

        expect(button().hasAttribute('aria-expanded')).withContext('the words alone say it is open').toBeFalse();
        expect(button().textContent?.trim()).toBe(t('common.hideTable'));
        expect(table()).withContext('the table is in the tree').not.toBeNull();
        const controlled = button().getAttribute('aria-controls');
        expect(controlled).withContext('aria-controls names the table container').toBeTruthy();
        expect(document.getElementById(controlled!)).withContext('and that container exists').toBe(scroller());
        expect(document.activeElement).withContext('opening leaves focus on the button').toBe(button());

        press(button());
        render();

        expect(button().hasAttribute('aria-expanded')).withContext('the words alone say it is closed again').toBeFalse();
        expect(button().textContent?.trim()).toBe(t('common.showAsTable'));
        expect(table()).toBeNull();
        expect(button().hasAttribute('aria-controls')).toBeFalse();
        expect(document.activeElement).withContext('closing keeps focus on the button').toBe(button());
      });
    }
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    const t = catalogTranslator(locale, { strict: true });

    it(`says its state once in ${locale}: the words turn, no aria-expanded stands beside them, closed or open`, () => {
      create({ locale });
      const said = (): string[] => [
        button().textContent?.trim() ?? '',
        ...button().getAttributeNames().filter(name => name === 'aria-expanded' || name === 'aria-pressed'),
      ];

      expect(said()).withContext('closed').toEqual([t('common.showAsTable')]);
      expect(accessibleName(button())).withContext('closed, the name a reader hears').toBe(t('common.showAsTable'));

      button().click();
      render();
      expect(said()).withContext('open').toEqual([t('common.hideTable')]);
      expect(accessibleName(button())).withContext('open, the name a reader hears').toBe(t('common.hideTable'));
      expect(button().getAttribute('aria-controls')).withContext('open, the region it names').toBe(scroller().id);

      button().click();
      render();
      expect(said()).withContext('closed again').toEqual([t('common.showAsTable')]);
      expect(t('common.showAsTable')).withContext('the two states read apart').not.toBe(t('common.hideTable'));
    });
  }

  it('opens a real table: the caption, a scope="col" header per column, a scope="row" header per row and an empty cell for a missing value', () => {
    const rows = rowsOf(3);
    create({ rows });
    button().click();
    render();

    const t = table()!;
    expect(t.caption?.textContent?.trim()).toBe(CAPTION);
    const heads = Array.from(t.querySelectorAll('thead th[scope="col"]')).map(th => th.textContent?.trim());
    expect(heads).toEqual(COLUMNS);

    const bodyRows = Array.from(t.querySelectorAll('tbody tr'));
    expect(bodyRows.length).toBe(rows.length);
    bodyRows.forEach((tr, i) => {
      const rowHeads = tr.querySelectorAll('th[scope="row"]');
      expect(rowHeads.length).withContext(`row ${i}: one row header`).toBe(1);
      expect(rowHeads[0].textContent?.trim()).toBe(rows[i].header);
      const cells = Array.from(tr.querySelectorAll('td')).map(td => td.textContent ?? '');
      expect(cells.map(c => c.trim())).toEqual(rows[i].cells.map(c => c ?? ''));
    });

    const firstProjection = bodyRows[0].querySelectorAll('td')[1];
    expect(firstProjection.textContent).withContext('a null cell is empty, not a dash or a zero').toBe('');
    expect(firstProjection.childElementCount).toBe(0);
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    const t = catalogTranslator(locale, { strict: true });

    it(`makes a table taller than its box a tab stop and a region with a name of its own in ${locale}, apart from the table's caption`, async () => {
      create({ locale, rows: rowsOf(200) });
      button().click();
      render();
      await afterTwoFrames();

      const box = scroller();
      const named = host().querySelector(`#${box.getAttribute('aria-labelledby')}`) as HTMLElement;
      expect(box.scrollHeight).withContext('200 rows overflow the box').toBeGreaterThan(box.clientHeight);
      expect(box.getAttribute('tabindex')).toBe('0');
      expect(box.getAttribute('role')).toBe('region');
      expect(accessibleName(box)).withContext("the region's name").toBe(t('common.tableScrollArea', { name: CAPTION }));
      expect(accessibleName(box)).withContext('holds the chart\'s name').toContain(CAPTION);
      expect(table()!.caption!.textContent?.trim()).withContext("the table's name, its caption").toBe(CAPTION);
      expect(accessibleName(box)).withContext('the two are not the same words').not.toBe(table()!.caption!.textContent?.trim());
      expect(named.hidden).withContext("the name's element is read through the region alone").toBeTrue();
      expect(box.contains(named)).withContext('and stands outside what the region scrolls').toBeFalse();
      expect(button().getAttribute('aria-controls')).toBe(box.id);
    });
  }

  it('keeps the column heads at the top of a long table that is scrolled, over an opaque ground and with their line', async () => {
    create({ rows: rowsOf(200) });
    button().click();
    render();
    await afterTwoFrames();
    const box = scroller();
    const heads = () => Array.from(table()!.querySelectorAll<HTMLElement>('thead th'));
    const lastRow = table()!.querySelector('tbody tr:last-child') as HTMLElement;

    box.scrollTop = box.scrollHeight;

    expect(box.scrollTop).withContext('scrolled to the last row').toBeGreaterThan(1000);
    expect(lastRow.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.getBoundingClientRect().bottom + 1);
    for (const head of heads()) {
      const style = getComputedStyle(head);
      expect(Math.abs(head.getBoundingClientRect().top - box.getBoundingClientRect().top))
        .withContext(`${head.textContent}: at the top of the box`)
        .toBeLessThanOrEqual(1);
      expect(colourChannels(style.backgroundColor)[3]).withContext(`${head.textContent}: an opaque ground`).toBe(255);
      expect(parseFloat(style.borderBlockEndWidth)).withContext(`${head.textContent}: its line`).toBeGreaterThanOrEqual(1);
    }
    const head = heads()[1];
    const middle = head.getBoundingClientRect();
    expect(head.contains(document.elementFromPoint(middle.left + middle.width / 2, middle.top + middle.height / 2)))
      .withContext('the head is in front of the row scrolled under it')
      .toBeTrue();
  });

  it('leaves a short table that fits its box out of the tab order and unnamed', async () => {
    create({ rows: rowsOf(2), width: 600 });
    button().click();
    render();
    await afterTwoFrames();

    const box = scroller();
    expect(box.scrollHeight).toBeLessThanOrEqual(box.clientHeight + 1);
    expect(box.hasAttribute('tabindex')).toBeFalse();
    expect(box.hasAttribute('role')).toBeFalse();
    expect(box.hasAttribute('aria-labelledby')).toBeFalse();
  });

  for (const scheme of AUDIT_SCHEMES) {
    it(`gives axe nothing to report, closed or open, in the ${scheme} scheme`, async () => {
      create({ rows: rowsOf(200) });
      standOnThePage(host());
      await withScheme(TestBed.inject(ThemeService), scheme, async () => {
        const closed = await runRefusingSkips(host(), axeOptions());
        expect(summarizeViolations(closed)).withContext('closed').toEqual([]);

        button().click();
        render();
        await afterTwoFrames();
        const open = await runRefusingSkips(host(), axeOptions());
        expect(summarizeViolations(open)).withContext('open').toEqual([]);
      });
    }, 20000);
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`in a 240px host at text size 1.3 in ${locale}, fits or wraps the button's words without cutting them, and scrolls a wide table inside its region, not the page`, async () => {
      const wide = ['Date', 'Actuals to date', 'Projected', 'Income', 'Total expenses', 'Savings rate'];
      const rows = Array.from({ length: 4 }, (_, i) => ({
        header: `Dec ${i + 1}, 2026`,
        cells: wide.slice(1).map(() => `$12,345.${i}0`),
      }));
      create({ locale, rows, columns: wide, width: 240 });
      atExtraLarge(fixture!);

      const label = button();
      expect(label.scrollWidth).withContext('the closed button clips nothing').toBeLessThanOrEqual(label.clientWidth + 1);
      expect(overflowBelow(label)).withContext('the closed button cuts no line').toBeLessThanOrEqual(0);
      expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(host().getBoundingClientRect().right + 1);

      label.click();
      render();
      await afterTwoFrames();

      expect(label.scrollWidth).withContext('the open button clips nothing').toBeLessThanOrEqual(label.clientWidth + 1);
      expect(overflowBelow(label)).withContext('the open button cuts no line').toBeLessThanOrEqual(0);
      const box = scroller();
      expect(box.scrollWidth).withContext('the table scrolls sideways inside its region').toBeGreaterThan(box.clientWidth);
      expect(box.getAttribute('role')).withContext('so the region is a named tab stop').toBe('region');
      expect(host().scrollWidth).withContext('the host does not scroll sideways').toBeLessThanOrEqual(host().clientWidth + 1);
      expect(document.documentElement.scrollWidth)
        .withContext('the document does not scroll sideways')
        .toBeLessThanOrEqual(document.documentElement.clientWidth + 1);
    });
  }
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`at text size 1.3 in ${locale}, grows the button with its words once a narrowing host makes them wrap, cutting none`, () => {
      const t = catalogTranslator(locale, { strict: true });
      create({ locale, width: 240 });
      atExtraLarge(fixture!);

      const control = button();
      const label = control.querySelector('.mdc-button__label') as HTMLElement;
      expect(label.textContent?.trim()).toBe(t('common.showAsTable'));
      expect(textLines(label)).withContext('one line in the widest host').toBe(1);
      const oneLine = control.getBoundingClientRect().height;

      let width = 240;
      while (width > 40 && textLines(label) < 2) {
        width -= 4;
        host().style.inlineSize = `${width}px`;
      }
      if (textLines(label) < 2) {
        fail(`no host width from 240px down to ${width}px made "${t('common.showAsTable')}" wrap`);
        return;
      }

      const outer = control.getBoundingClientRect();
      const inner = label.getBoundingClientRect();
      const at = `wrapped on ${textLines(label)} lines at a ${width}px host`;
      expect(inner.top).withContext(`${at}: label top`).toBeGreaterThanOrEqual(outer.top - 0.5);
      expect(inner.bottom).withContext(`${at}: label bottom`).toBeLessThanOrEqual(outer.bottom + 0.5);
      expect(inner.left).withContext(`${at}: label start`).toBeGreaterThanOrEqual(outer.left - 0.5);
      expect(inner.right).withContext(`${at}: label end`).toBeLessThanOrEqual(outer.right + 0.5);
      expect(control.scrollHeight).withContext(`${at}: no line cut below`).toBeLessThanOrEqual(control.clientHeight + 1);
      expect(control.scrollWidth).withContext(`${at}: nothing cut at the side`).toBeLessThanOrEqual(control.clientWidth + 1);
      expect(outer.height).withContext(`${at}: at least 40px tall`).toBeGreaterThanOrEqual(40);
      expect(outer.height).withContext(`${at}: taller than on one line (${oneLine}px)`).toBeGreaterThan(oneLine);

      if (locale === 'en') {
        const node = Array.from(label.childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) as Text;
        let from = 0;
        for (const word of node.data.split(/\s+/).filter(Boolean)) {
          const start = node.data.indexOf(word, from);
          from = start + word.length;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, from);
          const lines = new Set(Array.from(range.getClientRects()).filter(r => r.width > 0).map(r => Math.round(r.top)));
          expect(lines.size).withContext(`${at}: "${word}" stands on one line`).toBe(1);
        }
      }
    });
  }
});
