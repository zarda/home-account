import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FocusMonitor } from '@angular/cdk/a11y';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialogComponent, ConfirmDialogData } from './confirm-dialog.component';
import { provideAppDialogs } from '../../../core/config/dialog.config';
import { AccessibilityService } from '../../../core/services/accessibility.service';
import { TranslationService } from '../../../core/services/translation.service';
import {
  PALETTES,
  accessibleName,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  stackedLook,
  withAppCascade,
  afterTwoFrames,
  axeOptions,
  catalogTranslationStub,
  catalogTranslator,
  channels,
  closeEveryDialog,
  iconBox,
  iconSquare,
  inPalette,
  outlineClippedBy,
  paintedBackground,
  paintedColor,
  pinToggleFace,
  provideNoMotion,
  ratio,
  runRefusingSkips,
  settleAnimations,
  summarizeViolations,
  tokenValue,
  withTheme,
} from '../../../core/services/testing';
import type { Rgb } from '../../../core/utils/color-contrast.utils';
import { FONT_SCALES } from '../../../models';

describe('ConfirmDialogComponent', () => {
  let component: ConfirmDialogComponent;
  let fixture: ComponentFixture<ConfirmDialogComponent>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<ConfirmDialogComponent>>;

  const data: ConfirmDialogData = {
    title: 'Delete item',
    message: 'Are you sure?',
    confirmLabel: 'Delete',
    cancelLabel: 'Keep',
    confirmColor: 'warn',
    icon: 'delete',
  };

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [ConfirmDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ConfirmDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and expose the injected data', () => {
    expect(component).toBeTruthy();
    expect(component.data).toBe(data);
  });

  it('onConfirm closes the dialog with true', () => {
    component.onConfirm();
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('onCancel closes the dialog with false', () => {
    component.onCancel();
    expect(dialogRef.close).toHaveBeenCalledWith(false);
  });

  it('renders the provided action labels', () => {
    const buttons = fixture.nativeElement.querySelectorAll('mat-dialog-actions button');
    expect(buttons[0].textContent).toContain('Keep');
    expect(buttons[1].textContent).toContain('Delete');
  });

  it('sizes its icon at --text-2xl, its box and line box the same', () => {
    const icon = fixture.nativeElement.querySelector('mat-icon') as HTMLElement;
    expect(icon?.textContent?.trim()).toBe('delete');
    expect(iconBox(icon)).toEqual(iconSquare('--text-2xl'));
  });

  describe('label fallbacks', () => {
    it('falls back to translated common.cancel / common.confirm keys', async () => {
      TestBed.resetTestingModule();
      const bareData: ConfirmDialogData = { title: 'T', message: 'M' };
      await TestBed.configureTestingModule({
        imports: [ConfirmDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: dialogRef },
          { provide: MAT_DIALOG_DATA, useValue: bareData },
          provideNoMotion(),
        ],
      }).compileComponents();
      const bareFixture = TestBed.createComponent(ConfirmDialogComponent);
      bareFixture.detectChanges();

      const buttons = bareFixture.nativeElement.querySelectorAll('mat-dialog-actions button');
      expect(buttons[0].textContent).toContain('common.cancel');
      expect(buttons[1].textContent).toContain('common.confirm');
      expect(buttons[0].textContent).not.toContain('Cancel');
      expect(buttons[1].textContent).not.toContain('Confirm');
    });
  });

  describe('type-to-confirm', () => {
    async function createWith(
      overrides: Partial<ConfirmDialogData>
    ): Promise<ComponentFixture<ConfirmDialogComponent>> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ConfirmDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: dialogRef },
          { provide: MAT_DIALOG_DATA, useValue: { title: 'T', message: 'M', ...overrides } },
          provideNoMotion(),
        ],
      }).compileComponents();
      const created = TestBed.createComponent(ConfirmDialogComponent);
      created.detectChanges();
      return created;
    }

    function confirmButton(f: ComponentFixture<ConfirmDialogComponent>): HTMLButtonElement {
      return f.nativeElement.querySelectorAll('mat-dialog-actions button')[1] as HTMLButtonElement;
    }

    it('renders no input when requireText is absent', async () => {
      const f = await createWith({});
      expect(f.nativeElement.querySelector('input')).toBeNull();
      expect(confirmButton(f).disabled).toBeFalse();
    });

    it('keeps confirm disabled until the required text is typed', async () => {
      const f = await createWith({ requireText: 'DELETE' });
      const input = f.nativeElement.querySelector('input') as HTMLInputElement;

      expect(confirmButton(f).disabled).toBeTrue();

      input.value = 'DELE';
      input.dispatchEvent(new Event('input'));
      f.detectChanges();

      expect(confirmButton(f).disabled).toBeTrue();
    });

    it('enables confirm on an exact match', async () => {
      const f = await createWith({ requireText: 'DELETE' });
      const input = f.nativeElement.querySelector('input') as HTMLInputElement;

      input.value = 'DELETE';
      input.dispatchEvent(new Event('input'));
      f.detectChanges();

      const confirm = confirmButton(f);
      expect(confirm.disabled).toBeFalse();
      confirm.click();
      expect(dialogRef.close).toHaveBeenCalledWith(true);
    });
  });

  describe('colours', () => {
    const THEMES = ['light', 'dark'] as const;
    /** `undefined` is the default variant: every caller that is not destructive. */
    const VARIANTS = [
      { name: 'warn', confirmColor: 'warn' },
      { name: 'default', confirmColor: undefined },
    ] as const;

    /**
     * A fresh TestBed per variant, because the component reads its data once.
     * The host is painted with the surface Material gives the dialog
     * container (`dialog-container-color` is `surface` in M3), which is what
     * this component sits on in the app.
     */
    async function render(overrides: Partial<ConfirmDialogData>): Promise<HTMLElement> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ConfirmDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: dialogRef },
          { provide: MAT_DIALOG_DATA, useValue: { title: 'T', message: 'M', ...overrides } },
          provideNoMotion(),
        ],
      }).compileComponents();
      const created = TestBed.createComponent(ConfirmDialogComponent);
      created.detectChanges();
      const host = created.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.background = 'var(--mat-sys-surface)';
      return host;
    }

    /** `el`'s top border as painted over what lies behind it. */
    function paintedBorder(el: Element): Rgb {
      const { rgb, alpha } = channels(getComputedStyle(el).borderTopColor);
      const behind = paintedBackground(el);
      const mix = (i: 0 | 1 | 2) => Math.round(rgb[i] * alpha + behind[i] * (1 - alpha));
      return [mix(0), mix(1), mix(2)];
    }

    /**
     * The element that draws the type-to-confirm field's edge: the notched
     * outline when the input sits in a Material field, else the input's own
     * border.
     */
    function boundaryOf(input: HTMLInputElement): Element {
      return input.closest('.mat-mdc-form-field')?.querySelector('.mdc-notched-outline__leading') ?? input;
    }

    it('paints the icon at 3:1 or better on its circle, and the circle apart from the dialog, for warn and the default, in both themes', async () => {
      for (const variant of VARIANTS) {
        const host = await render({ icon: 'delete', confirmColor: variant.confirmColor });
        const icon = host.querySelector('mat-icon') as HTMLElement;
        const circle = icon.parentElement as HTMLElement;
        for (const theme of THEMES) {
          withTheme(theme, () => {
            expect(ratio(paintedColor(icon), paintedBackground(circle)))
              .withContext(`${theme} ${variant.name} icon on its circle`)
              .toBeGreaterThanOrEqual(3);
            expect(ratio(paintedBackground(circle), paintedBackground(host)))
              .withContext(`${theme} ${variant.name} circle on the dialog, past the floor a tint must clear to show as a circle at all, not a contrast bar (--color-primary-light measures 1.06 on the light dialog)`)
              .toBeGreaterThanOrEqual(1.1);
          });
        }
      }
    });

    it('paints the confirm button in the error role for warn and in the primary role for the default, in both themes', async () => {
      for (const variant of VARIANTS) {
        const host = await render({ confirmColor: variant.confirmColor });
        const confirm = host.querySelector('button[mat-flat-button], button.mat-mdc-unelevated-button') as HTMLElement;
        expect(confirm).withContext(`${variant.name} confirm button`).toBeTruthy();
        const [fill, words] = variant.name === 'warn' ? ['--mat-sys-error', '--mat-sys-on-error'] : ['--mat-sys-primary', '--mat-sys-on-primary'];
        for (const theme of THEMES) {
          withTheme(theme, () => {
            const probe = document.createElement('div');
            probe.style.backgroundColor = `var(${fill})`;
            host.appendChild(probe);
            const expected = getComputedStyle(probe).backgroundColor;
            probe.style.backgroundColor = '';
            probe.style.color = `var(${words})`;
            const expectedWords = getComputedStyle(probe).color;
            probe.remove();
            expect(getComputedStyle(confirm).backgroundColor).withContext(`${theme} ${variant.name} fill`).toBe(expected);
            expect(getComputedStyle(confirm).color).withContext(`${theme} ${variant.name} words`).toBe(expectedWords);
          });
        }
      }
    });

    it('labels the type-to-confirm field and draws its outline at 3:1 or better, in both themes', async () => {
      const host = await render({ requireText: 'DELETE' });
      const input = host.querySelector('input') as HTMLInputElement;

      expect(Array.from(input.labels ?? [], label => label.textContent?.trim()))
        .withContext('a visible label names the field')
        .toEqual(['DELETE']);

      const edge = boundaryOf(input);
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expect(ratio(paintedBorder(edge), paintedBackground(edge)))
            .withContext(`${theme} field outline on the dialog`)
            .toBeGreaterThanOrEqual(3);
        });
      }
    });
  });
});

type Locale = 'en' | 'ja' | 'tc';

/** The two confirms the account deletion opens in turn, as `DataManagementComponent` gives them, in `locale`'s own words. */
function deletionConfirms(locale: Locale): Record<'backup' | 'warning', ConfirmDialogData> {
  const t = catalogTranslator(locale, { strict: true });
  return {
    backup: {
      title: t('settings.deleteAccountBackupTitle'),
      message: t('settings.deleteAccountBackupMessage'),
      confirmLabel: t('settings.deleteAccountBackupExport'),
      cancelLabel: t('settings.deleteAccountBackupSkip'),
      confirmColor: 'primary',
      icon: 'download',
    },
    warning: {
      title: t('settings.deleteAccountTitle'),
      message: t('settings.deleteAccountWarning'),
      confirmLabel: t('settings.deleteAccountConfirm'),
      confirmColor: 'warn',
      icon: 'warning',
    },
  };
}

/** The deletion's third confirm, the one with a field: type DELETE. */
function typedConfirm(locale: Locale): ConfirmDialogData {
  const t = catalogTranslator(locale, { strict: true });
  return {
    title: t('settings.finalConfirmation'),
    message: t('settings.deleteAccountTypeConfirm'),
    confirmLabel: t('settings.deleteAccountFinal'),
    confirmColor: 'warn',
    requireText: 'DELETE',
  };
}

/**
 * The confirm a transaction's Delete opens, as `TransactionListComponent`
 * gives it, for a row whose description is a URL: one word of a hundred
 * characters and more, with no space to break at.
 */
function quotedUrlConfirm(): ConfirmDialogData {
  const t = catalogTranslator('en', { strict: true });
  return {
    title: t('transactions.deleteTransaction'),
    message:
      'Are you sure you want to delete "https://example.com/billing/invoices/2026-07-03/subscription-renewal-annual-plan-reference-A1B2C3D4E5F6"?',
    confirmLabel: t('common.delete'),
    cancelLabel: t('common.cancel'),
    confirmColor: 'warn',
    icon: 'delete',
  };
}

/** A name of one word no line of a phone's pane holds: a hundred characters and more with no space to break at. */
const LONG_NAME = 'https://example.com/billing/invoices/2026-07-03/subscription-renewal-annual-plan-reference-A1B2C3D4E5F6';

/**
 * The other confirms whose sentence quotes a name the account wrote, by the
 * key each caller reads and the params it fills, the name set to `LONG_NAME`:
 * a category's, a recurring rule's, a budget's and a goal's Delete, an import
 * row's Remove, an invitation's Accept, a member's Remove, a household's
 * Dissolve and a contribution's Delete. Each gets the breaking rule through
 * the same paragraph the transaction's Delete does (#671).
 */
const NAME_QUOTING_CONFIRMS: readonly (readonly [string, Record<string, string | number>])[] = [
  ['settings.deleteCategoryConfirm', { name: LONG_NAME }],
  ['settings.deleteRecurringMessage', { name: LONG_NAME }],
  ['budget.deleteConfirmMessage', { name: LONG_NAME }],
  ['goal.deleteMessage', { name: LONG_NAME }],
  ['import.removeRowConfirm', { description: LONG_NAME }],
  ['household.setup.acceptDisclosure', { from: 'Robin', name: LONG_NAME }],
  ['household.members.removeMessage', { name: LONG_NAME }],
  ['household.members.dissolveTypeConfirm', { text: 'DISSOLVE', name: LONG_NAME }],
  ['household.plans.deleteContributionMessage', { amount: '$1,250.00', date: 'Mar 3, 2026', name: LONG_NAME }],
];

/** The box round the words of `el` as they are laid out, which a word that cannot break carries past `el`'s own box. */
function wordsOf(el: HTMLElement): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect();
}

/** The height a 640px window leaves a dialog: the stylesheet's `min(90vh, 100dvh - 24px)`. */
const PHONE_PANE_HEIGHT = 576;

/**
 * The widths a 320px window has given a dialog: 288px, the window less a
 * 16px gutter a side, when #617 was read; 320px since a phone's dialog is
 * as wide as its window.
 */
const PHONE_PANE_WIDTHS = [288, 320] as const;

/**
 * The languages and text sizes each phone pane is read at, and whether the
 * case requires the message to scroll there. In English it must: both
 * messages run to twice the room and more at either size, in any face. In
 * Japanese and Traditional Chinese the glyphs come from the machine's own
 * CJK face (Karma serves no fonts, and the pinned face has none), and the
 * runner's is narrower, so a case that required a scroll would lean on that
 * face: those cases hold the container to a region exactly when it scrolls.
 * On a Mac every one of them scrolls but the two Chinese messages at the
 * default size in the 320px pane, which fit.
 */
const PHONE_READINGS: readonly { locale: Locale; scale: number; mustScroll: boolean }[] = [
  { locale: 'en', scale: FONT_SCALES[0], mustScroll: true },
  { locale: 'en', scale: FONT_SCALES[2], mustScroll: true },
  { locale: 'ja', scale: FONT_SCALES[0], mustScroll: false },
  { locale: 'ja', scale: FONT_SCALES[2], mustScroll: false },
  { locale: 'tc', scale: FONT_SCALES[0], mustScroll: false },
  { locale: 'tc', scale: FONT_SCALES[2], mustScroll: false },
];

/** Whether `outer` holds `inner`, to half a pixel. */
function holds(outer: DOMRectReadOnly, inner: DOMRectReadOnly): boolean {
  return (
    inner.left >= outer.left - 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.bottom <= outer.bottom + 0.5
  );
}

/** What a case reads of an open confirm. */
interface OpenConfirm {
  pane: HTMLElement;
  container: HTMLElement;
  host: HTMLElement;
  title: HTMLElement;
  content: HTMLElement;
  message: HTMLElement;
  cancel: HTMLButtonElement;
  confirm: HTMLButtonElement;
}

describe("ConfirmDialogComponent, opened through MatDialog under the app's options", () => {
  afterEach(closeEveryDialog);

  function configure(locale: Locale): void {
    TestBed.configureTestingModule({
      providers: [
        provideAppDialogs(),
        provideNoMotion(),
        { provide: TranslationService, useValue: catalogTranslationStub(locale) },
      ],
    });
  }

  /**
   * Opens a confirm as the app does, `data` alone, and gives back its parts
   * once focus has been placed. With `phone`, the pane is the one a 640px
   * tall window of that width gives: the width through the two variables a
   * pane reads its width from, laid on the overlay container as the phone
   * rule lays them on the root, and the height as the pane's own cap, which
   * Karma's 413px window would otherwise set at 372px. Both stand before the
   * dialog renders, so its first render is in that pane. The text size is
   * set through the service that sets it in the app. The face is pinned on
   * the container (Karma serves no fonts), the title's token with it.
   *
   * Two frames go by before the parts are read. Material marks a dialog
   * that has an actions row with a class that lands a pass after the first
   * render and takes the 20px of bottom padding off the message's
   * container, so a message within 20px of its room overflows at the first
   * render and fits a frame later, when the sizes are reported.
   */
  async function open(data: ConfirmDialogData, phone?: { width: number; scale: number }): Promise<OpenConfirm> {
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    pinToggleFace(overlay);
    overlay.style.setProperty('--mat-sys-headline-small-font', overlay.style.fontFamily);
    for (const variable of ['--dialog-width-standard', '--dialog-max-width']) {
      if (phone) overlay.style.setProperty(variable, `${phone.width}px`);
      else overlay.style.removeProperty(variable);
    }
    if (phone && phone.scale !== 1) {
      TestBed.inject(AccessibilityService).setFontScale(phone.scale);
      TestBed.tick();
      settleAnimations(document);
      expect(getComputedStyle(document.documentElement).fontSize)
        .withContext(`the root font-size at text size ${phone.scale}`)
        .toBe(`${16 * phone.scale}px`);
    }

    const ref = TestBed.inject(MatDialog).open(
      ConfirmDialogComponent,
      phone ? { data, maxHeight: `${PHONE_PANE_HEIGHT}px` } : { data }
    );
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());
    TestBed.tick();
    await afterTwoFrames();

    const container = document.getElementById(ref.id) as HTMLElement;
    const buttons = container.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button');
    return {
      pane: container.closest('.cdk-overlay-pane') as HTMLElement,
      container,
      host: container.querySelector('app-confirm-dialog') as HTMLElement,
      title: container.querySelector('h2') as HTMLElement,
      content: container.querySelector('mat-dialog-content') as HTMLElement,
      message: container.querySelector('mat-dialog-content p') as HTMLElement,
      cancel: buttons[0],
      confirm: buttons[1],
    };
  }

  /** The three attributes of a scroll region, as they stand on the message's container. */
  function regionOf(content: HTMLElement): { tabindex: string | null; role: string | null; labelledby: string | null } {
    return {
      tabindex: content.getAttribute('tabindex'),
      role: content.getAttribute('role'),
      labelledby: content.getAttribute('aria-labelledby'),
    };
  }

  /** Each element of the confirm a Tab stops on, in the document's order: `region` for the message's container, a control by its words. */
  function tabStops({ host, content }: OpenConfirm): string[] {
    return Array.from(host.querySelectorAll<HTMLElement>('*'))
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled'))
      .map(el => (el === content ? 'region' : el.tagName === 'INPUT' ? 'field' : (el.textContent ?? '').trim()));
  }

  /** The boxes between the message's container and the pane, the pane included, that have more than they show, by tag. */
  function scrollersRound({ content, pane }: OpenConfirm): string[] {
    const found: string[] = [];
    for (let node = content.parentElement; node; node = node === pane ? null : node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1) found.push(node.tagName.toLowerCase());
    }
    return found;
  }

  const SCROLLABLE_REGION = { type: 'rule' as const, values: ['scrollable-region-focusable'] };

  for (const width of PHONE_PANE_WIDTHS) {
    for (const { locale, scale, mustScroll } of PHONE_READINGS) {
      for (const which of ['backup', 'warning'] as const) {
        const held = mustScroll
          ? `scrolls the message of the deletion's ${which} confirm, and nothing else, as a tab stop named by the title, before the buttons`
          : `holds the message of the deletion's ${which} confirm to a tab stop named by the title, before the buttons, exactly when it scrolls, and scrolls nothing else`;
        it(
          `${held}, in a ${width} by ${PHONE_PANE_HEIGHT} pane (${locale}, text size ${scale}), with first focus on the first button`,
          async () => {
            configure(locale);
            const data = deletionConfirms(locale)[which];
            const opened = await open(data, { width, scale });
            const { pane, container, title, content, message, cancel, confirm } = opened;
            const box = pane.getBoundingClientRect();
            const scrolls = content.scrollHeight > content.clientHeight + 1;

            expect(document.activeElement).withContext('first focus, on the first button').toBe(cancel);

            expect(box.width).withContext("the pane's width").toBeCloseTo(width, 0);
            expect(box.height).withContext("the pane's height, no more than its cap").toBeLessThanOrEqual(PHONE_PANE_HEIGHT + 0.5);
            if (mustScroll) {
              expect(scrolls).withContext("the message's container has more than it shows").toBeTrue();
              expect(box.height).withContext("the pane's height, its cap").toBeCloseTo(PHONE_PANE_HEIGHT, 0);
            }
            expect(scrollersRound(opened)).withContext('nothing round it scrolls').toEqual([]);

            expect(regionOf(content))
              .withContext(`the message's container, which ${scrolls ? 'scrolls' : 'holds its message'}`)
              .toEqual(scrolls ? { tabindex: '0', role: 'region', labelledby: title.id } : { tabindex: null, role: null, labelledby: null });
            expect(content.tabIndex).withContext('a tab stop when it scrolls').toBe(scrolls ? 0 : -1);
            if (scrolls) {
              expect(accessibleName(content)).withContext("named by the title's words").toBe(data.title);
            }
            expect(tabStops(opened))
              .withContext('the tab stops, in order')
              .toEqual([...(scrolls ? ['region'] : []), cancel.textContent!.trim(), confirm.textContent!.trim()]);

            const places = () => [title, cancel, confirm].map(el => el.getBoundingClientRect().toJSON());
            const before = places();
            content.scrollTop = content.scrollHeight;
            if (scrolls) {
              expect(content.scrollTop).withContext('scrolled to its end').toBeGreaterThan(0);
            }
            expect(message.getBoundingClientRect().bottom)
              .withContext("the message's last line, in view")
              .toBeLessThanOrEqual(content.getBoundingClientRect().bottom + 1);
            expect(places()).withContext('the title and both buttons, where they stood').toEqual(before);
            for (const [name, part] of [['title', title], ['first button', cancel], ['second button', confirm]] as const) {
              expect(holds(box, part.getBoundingClientRect())).withContext(`the ${name}, inside the pane`).toBeTrue();
            }

            const results = await runRefusingSkips(container, { ...axeOptions(), runOnly: SCROLLABLE_REGION });
            expect(summarizeViolations(results)).withContext('axe over the dialog').toEqual([]);
          },
          15000
        );
      }
    }
  }

  for (const width of PHONE_PANE_WIDTHS) {
    it(
      `breaks the long word of a message that quotes a URL, so the message's container has nothing to show sideways and the words end inside it on more than one line, in a ${width} by ${PHONE_PANE_HEIGHT} pane`,
      async () => {
        configure('en');
        const { pane, content, message } = await open(quotedUrlConfirm(), { width, scale: 1 });
        const room = content.getBoundingClientRect();

        expect(pane.getBoundingClientRect().width).withContext("the pane's width").toBeCloseTo(width, 0);
        expect(content.scrollWidth)
          .withContext(`the message's container: ${content.scrollWidth} wide inside, ${content.clientWidth} shown`)
          .toBeLessThanOrEqual(content.clientWidth + 1);
        expect(message.getBoundingClientRect().right)
          .withContext("the paragraph's right edge, inside its container's")
          .toBeLessThanOrEqual(room.right + 0.5);
        expect(wordsOf(message).right)
          .withContext("the words' right edge, inside their container's")
          .toBeLessThanOrEqual(room.right + 0.5);
        expect(wordsOf(message).left)
          .withContext("the words' left edge, inside their container's")
          .toBeGreaterThanOrEqual(room.left - 0.5);
        expect(wordsOf(message).height)
          .withContext('the message, on more than one line')
          .toBeGreaterThan(1.5 * parseFloat(getComputedStyle(message).lineHeight));
      },
      15000
    );

    it(
      `gives a message that quotes a URL no region once its long word breaks and it fits: no tab stop, no role, no name, the two buttons the only stops and first focus on the first, in a ${width} by ${PHONE_PANE_HEIGHT} pane`,
      async () => {
        configure('en');
        const opened = await open(quotedUrlConfirm(), { width, scale: 1 });
        const { content, cancel, confirm } = opened;

        expect(content.scrollHeight)
          .withContext('the message, inside its container from top to bottom')
          .toBeLessThanOrEqual(content.clientHeight + 1);
        expect(regionOf(content))
          .withContext("the container of a message that fits once it wraps")
          .toEqual({ tabindex: null, role: null, labelledby: null });
        expect(content.tabIndex).withContext('no tab stop').toBe(-1);
        expect(tabStops(opened))
          .withContext('the tab stops, in order')
          .toEqual([cancel.textContent!.trim(), confirm.textContent!.trim()]);
        expect(document.activeElement).withContext('first focus, on the first button').toBe(cancel);
      },
      15000
    );
  }

  for (const [key, params] of NAME_QUOTING_CONFIRMS) {
    it(
      `breaks the long name ${key} quotes, so the sentence ends inside its container on more than one line with nothing to show sideways, in a ${PHONE_PANE_WIDTHS[0]} by ${PHONE_PANE_HEIGHT} pane`,
      async () => {
        configure('en');
        const t = catalogTranslator('en', { strict: true });
        const sentence = t(key, params);
        expect(sentence).withContext('the sentence, which quotes the name').toContain(LONG_NAME);
        const { content, message } = await open(
          { ...quotedUrlConfirm(), message: sentence },
          { width: PHONE_PANE_WIDTHS[0], scale: 1 }
        );
        const room = content.getBoundingClientRect();

        expect(message.textContent).withContext('the sentence, as the dialog draws it').toContain(LONG_NAME);
        expect(content.scrollWidth)
          .withContext(`the message's container: ${content.scrollWidth} wide inside, ${content.clientWidth} shown`)
          .toBeLessThanOrEqual(content.clientWidth + 1);
        expect(wordsOf(message).right).withContext("the words' right edge, inside their container's").toBeLessThanOrEqual(room.right + 0.5);
        expect(wordsOf(message).left).withContext("the words' left edge, inside their container's").toBeGreaterThanOrEqual(room.left - 0.5);
        expect(wordsOf(message).height)
          .withContext('the sentence, on more than one line')
          .toBeGreaterThan(1.5 * parseFloat(getComputedStyle(message).lineHeight));
      },
      15000
    );
  }

  for (const width of PHONE_PANE_WIDTHS) {
    it(
      `breaks one long name in the title, so the words end inside the pane on more than one line and nothing scrolls sideways, in a ${width} by ${PHONE_PANE_HEIGHT} pane`,
      async () => {
        configure('en');
        const t = catalogTranslator('en', { strict: true });
        const name = 'Wolfeschlegelstein'.repeat(4).slice(0, 60);
        const { pane, container, host, title } = await open(
          { title: t('household.members.removeTitle', { name }), message: 'Are you sure?', confirmColor: 'warn' },
          { width, scale: 1 }
        );
        const room = pane.getBoundingClientRect();

        expect(name.length).withContext('one name of sixty letters, with no place to break').toBe(60);
        expect(title.textContent).withContext('the title holds the whole name').toContain(name);
        expect(room.width).withContext("the pane's width").toBeCloseTo(width, 0);
        expect(wordsOf(title).right).withContext("the title's words, inside the pane's right edge").toBeLessThanOrEqual(room.right + 0.5);
        expect(wordsOf(title).left).withContext("the title's words, inside the pane's left edge").toBeGreaterThanOrEqual(room.left - 0.5);
        expect(title.getBoundingClientRect().right).withContext("the title's own box, inside the pane").toBeLessThanOrEqual(room.right + 0.5);
        for (const [what, box] of [
          ['the pane', pane],
          ['the dialog container', container],
          ['the dialog surface', container.querySelector<HTMLElement>('.mat-mdc-dialog-surface')!],
          ['the confirm', host],
          ['the title', title],
        ] as const) {
          expect(box.scrollWidth)
            .withContext(`${what}: ${box.scrollWidth} wide inside, ${box.clientWidth} shown`)
            .toBeLessThanOrEqual(box.clientWidth + 1);
        }
        expect(wordsOf(title).height)
          .withContext('the title, its name broken over lines of its own: more than "Remove" and one line of name')
          .toBeGreaterThan(2.5 * parseFloat(getComputedStyle(title).lineHeight));
      },
      15000
    );
  }

  it('gives a short message no region in the default pane: no tab stop, no role, no name, and one tab stop fewer than a confirm whose message scrolls (pin)', async () => {
    configure('en');

    const short = await open({ title: 'Delete item', message: 'Are you sure?' });
    expect(short.content.scrollHeight).withContext('the message, inside its container').toBeLessThanOrEqual(short.content.clientHeight);
    expect(regionOf(short.content)).withContext("a short message's container").toEqual({ tabindex: null, role: null, labelledby: null });
    expect(short.content.tabIndex).withContext('no tab stop').toBe(-1);
    const t = catalogTranslator('en', { strict: true });
    const shortStops = tabStops(short);
    expect(shortStops).withContext('a short confirm').toEqual([t('common.cancel'), t('common.confirm')]);
    await closeEveryDialog();

    const long = await open(deletionConfirms('en').warning, { width: 288, scale: 1 });
    expect(tabStops(long))
      .withContext('a confirm that scrolls')
      .toEqual(['region', t('common.cancel'), t('settings.deleteAccountConfirm')]);
    expect(tabStops(long).length - shortStops.length).withContext('one more, the region').toBe(1);
  });

  it('puts first focus on the first button of a confirm with no field, in the default pane, whether its message fits or scrolls there (pin)', async () => {
    configure('en');

    const short = await open({ title: 'Delete item', message: 'Are you sure?' });
    expect(document.activeElement).withContext('a short message').toBe(short.cancel);
    await closeEveryDialog();

    const long = await open(deletionConfirms('en').backup);
    expect(long.content.scrollHeight)
      .withContext("the backup message, past what Karma's short window leaves the default pane")
      .toBeGreaterThan(long.content.clientHeight + 1);
    expect(long.content.tabIndex).withContext('the region, a tab stop before the buttons').toBe(0);
    expect(document.activeElement).withContext('a message that scrolls').toBe(long.cancel);
  });

  it('puts first focus on the type-to-confirm field, in the default pane and in a phone pane, and still when the message above the field scrolls and the region holding it is a tab stop (pin)', async () => {
    configure('en');
    const field = (opened: OpenConfirm) => opened.container.querySelector('input');

    const inDefault = await open(typedConfirm('en'));
    expect(field(inDefault)).withContext('the field').not.toBeNull();
    expect(document.activeElement).withContext('the default pane').toBe(field(inDefault));
    await closeEveryDialog();

    const onPhone = await open(typedConfirm('en'), { width: 288, scale: FONT_SCALES[2] });
    expect(document.activeElement).withContext('a 288px pane at Extra large').toBe(field(onPhone));
    await closeEveryDialog();

    const scrolling = await open({ ...deletionConfirms('en').warning, requireText: 'DELETE' }, { width: 288, scale: FONT_SCALES[2] });
    expect(tabStops(scrolling)).withContext('the region, then the field inside it, then Cancel: Confirm waits for the word').toEqual(['region', 'field', scrolling.cancel.textContent!.trim()]);
    expect(document.activeElement).withContext('a field under a message that scrolls').toBe(field(scrolling));
  });

  it("draws the app's focus outline round a scrolling message a key focused, 3:1 or better on the dialog and cut by nothing round it, in every palette", async () => {
    configure('en');
    const { content } = await open(deletionConfirms('en').warning, { width: 288, scale: 1 });

    TestBed.inject(FocusMonitor).focusVia(content, 'keyboard');
    expect(document.activeElement).withContext('focus took').toBe(content);
    expect(content.matches(':focus-visible')).withContext('focused as a key press does').toBeTrue();
    for (const palette of PALETTES) {
      inPalette(palette.classes, () => {
        settleAnimations(document);
        const focused = getComputedStyle(content);
        expect({
          style: focused.outlineStyle,
          width: focused.outlineWidth,
          offset: focused.outlineOffset,
          colour: focused.outlineColor,
        })
          .withContext(`${palette.name}: the app's own outline, in --color-primary 2px outside the region, 3px wide under high contrast`)
          .toEqual({
            style: 'solid',
            width: palette.classes.includes('high-contrast') ? '3px' : '2px',
            offset: '2px',
            colour: tokenValue('--color-primary'),
          });
        expect(ratio(channels(focused.outlineColor).rgb, paintedBackground(content)))
          .withContext(`${palette.name}: the outline on the dialog it is drawn over`)
          .toBeGreaterThanOrEqual(3);
        expect(outlineClippedBy(content)).withContext(`${palette.name}: what cuts the outline off`).toEqual([]);
      });
    }
  });

  it("gives its pair the shared action row, centred above 480px with no margin over it, and stacks it under the phone rule", async () => {
    configure('en');
    const { container } = await open({ title: 'Delete item', message: 'Are you sure?' });

    withAppCascade(() => {
      const look = actionRowLook(container);
      expectSharedRow(look, 'the confirm');
      expect(look.buttons[0].kind).withContext('its way out').toBe('stroked');
      expect(look.justifyContent).withContext('the pair, centred').toBe('center');
      expect(getComputedStyle(look.row).marginTop).withContext('no margin over the row').toBe('0px');
      expectStacked(stackedLook(container), 'the confirm');
    });
  });
});
