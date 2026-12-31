import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { MatDialog } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, firstValueFrom, of } from 'rxjs';
import { AboutComponent } from './about.component';
import { FeedbackDialogComponent } from './feedback-dialog/feedback-dialog.component';
import { AccessibilityService } from '../../core/services/accessibility.service';
import { AuthService } from '../../core/services/auth.service';
import { DateFormatService } from '../../core/services/date-format.service';
import { FeedbackService } from '../../core/services/feedback.service';
import { NotificationService } from '../../core/services/notification.service';
import { ClientShutDownError } from '../../core/utils/firebase-error.utils';
import { OnboardingService } from '../../core/services/onboarding.service';
import { PageArrivalService } from '../../core/services/page-arrival.service';
import { PwaService } from '../../core/services/pwa.service';
import { ThemeService } from '../../core/services/theme.service';
import { TranslationService } from '../../core/services/translation.service';
import { provideAppDialogs } from '../../core/config/dialog.config';
import { FeedbackEntry } from '../../models';
import {
  AUDIT_SCHEMES,
  accessibleName,
  atExtraLarge,
  catalogTranslator,
  closeEveryDialog,
  computedAs,
  createTranslationStub,
  echoTranslation,
  expectEachContrastScored,
  expectGlyphSquare,
  expectIconCentred,
  expectIconHeld,
  expectPainted,
  overflowOf,
  provideNoMotion,
  runAxe,
  settleAnimations,
  summarizeViolations,
  textLines,
  tokenValue,
  withScheme,
  withTheme,
  expectStandsAtShellEdge,
  PALETTES,
  inPalette,
  withAppCascade,
  channels,
  ratio,
  paintedBackground,
} from '../../core/services/testing';
import packageJson from '../../../../package.json';

/** The PwaService surface the About page reads, as signals each case sets. */
interface PwaStub {
  canPromptInstall: WritableSignal<boolean>;
  isIOS: WritableSignal<boolean>;
  isStandalone: WritableSignal<boolean>;
  promptInstall: jasmine.Spy<() => Promise<void>>;
}

describe('AboutComponent', () => {
  let component: AboutComponent;
  let fixture: ComponentFixture<AboutComponent>;
  let mockDialog: jasmine.SpyObj<MatDialog>;
  let mockFeedback: jasmine.SpyObj<FeedbackService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let mockOnboarding: jasmine.SpyObj<OnboardingService>;
  let mockPwa: PwaStub;

  beforeEach(async () => {
    const translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake(echoTranslation);

    mockDialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    mockFeedback = jasmine.createSpyObj<FeedbackService>('FeedbackService', [
      'watchOwn',
      'delete',
    ]);
    mockFeedback.watchOwn.and.returnValue(of([]));
    mockFeedback.delete.and.resolveTo();
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info']);
    const dateFormat = jasmine.createSpyObj<DateFormatService>('DateFormatService', ['formatDate']);
    dateFormat.formatDate.and.returnValue('2026-08-15');
    mockOnboarding = jasmine.createSpyObj<OnboardingService>('OnboardingService', ['show']);
    mockPwa = {
      canPromptInstall: signal(false),
      isIOS: signal(false),
      isStandalone: signal(false),
      promptInstall: jasmine.createSpy('promptInstall'),
    };
    mockPwa.promptInstall.and.callFake(async () => mockPwa.canPromptInstall.set(false));

    await TestBed.configureTestingModule({
      imports: [AboutComponent],
      providers: [
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: mockDialog },
        { provide: FeedbackService, useValue: mockFeedback },
        { provide: NotificationService, useValue: notifications },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: OnboardingService, useValue: mockOnboarding },
        { provide: AuthService, useValue: { userId: () => 'user-1' } },
        { provide: PwaService, useValue: mockPwa },
        provideRouter([]),
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AboutComponent);
    component = fixture.componentInstance;
  });

  it('stands at the shell\'s left edge, pads nothing inline and caps its width at 800px', () => {
    expectStandsAtShellEdge(fixture, '.about-container', '800px');
  });

  it('should create with version metadata', () => {
    expect(component).toBeTruthy();
    expect(component.appVersion).toBe(packageJson.version);
    expect(component.currentYear).toBe(new Date().getFullYear());
  });

  it('derives the Built With Angular version from the installed dependency', () => {
    const expectedMajor = parseInt(
      packageJson.dependencies['@angular/core'].replace(/^[^\d]*/, ''),
      10
    );
    expect(component.angularMajorVersion).toBe(expectedMajor);
    expect(component.angularMajorVersion).toBeGreaterThanOrEqual(22);
  });

  it('shows the real launcher icon in the app info card', async () => {
    fixture.detectChanges();
    const icon = fixture.nativeElement.querySelector('.app-icon img') as HTMLImageElement;
    expect(icon).toBeTruthy();
    expect(icon.getAttribute('src')).toBe('assets/icons/icon-128x128.png');
    await expectAsync(icon.decode()).toBeResolved();
    expect(icon.naturalWidth).toBeGreaterThan(0);
  });

  it('shows the donate section on web', () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(false);
    fixture = TestBed.createComponent(AboutComponent);
    expect(fixture.componentInstance.showDonateSection()).toBeTrue();
  });

  it('hides the donate section on native platforms', () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
    fixture = TestBed.createComponent(AboutComponent);
    expect(fixture.componentInstance.showDonateSection()).toBeFalse();
  });

  describe('the donate button', () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    for (const scale of ['1', '1.3'] as const) {
      it(`stays Material's 40 px with its label on one line at scale ${scale}`, () => {
        document.documentElement.style.setProperty('--app-font-scale', scale);
        spyOn(Capacitor, 'isNativePlatform').and.returnValue(false);
        fixture = TestBed.createComponent(AboutComponent);
        const host = fixture.nativeElement as HTMLElement;
        host.style.fontFamily = FACE;
        for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
          host.style.setProperty(token, FACE);
        }
        fixture.detectChanges();

        const button = host.querySelector('.donate-button') as HTMLElement | null;
        expect(button).withContext('the donate button').toBeTruthy();
        if (!button) return;
        expect(textLines(button.querySelector('.mdc-button__label') as HTMLElement)).withContext('label lines').toBe(1);
        expect(button.getBoundingClientRect().height).withContext('height, px').toBe(40);
      });
    }
  });

  it('openDonateLink opens a configured url in a new tab', () => {
    const openSpy = spyOn(window, 'open');
    component.donationUrl = 'https://example.com/donate';
    component.openDonateLink();
    expect(openSpy).toHaveBeenCalledWith('https://example.com/donate', '_blank');
  });

  it('openDonateLink does nothing when no url is configured', () => {
    const openSpy = spyOn(window, 'open');
    component.donationUrl = '';
    component.openDonateLink();
    expect(openSpy).not.toHaveBeenCalled();
  });

  describe('welcome replay card', () => {
    it('renders with its translated replay button', () => {
      fixture.detectChanges();
      const card = fixture.nativeElement.querySelector('.welcome-card');
      expect(card).toBeTruthy();
      const button = card.querySelector('.welcome-button');
      expect(button).toBeTruthy();
      expect(button.textContent).toContain('about.welcome.replayButton');
    });

    it('replays the welcome from the card button', () => {
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.welcome-button') as HTMLButtonElement).click();
      expect(mockOnboarding.show).toHaveBeenCalled();
    });
  });

  describe('install card', () => {
    const card = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.install-card');
    const installButton = () => card()?.querySelector<HTMLButtonElement>('.install-button') ?? null;
    const steps = () => [...(card()?.querySelectorAll('.install-steps li') ?? [])];

    function render(state: { canPromptInstall?: boolean; isIOS?: boolean; isStandalone?: boolean }): void {
      mockPwa.canPromptInstall.set(state.canPromptInstall ?? false);
      mockPwa.isIOS.set(state.isIOS ?? false);
      mockPwa.isStandalone.set(state.isStandalone ?? false);
      fixture.detectChanges();
    }

    it('offers the prompt the browser handed over, and the button raises it', () => {
      render({ canPromptInstall: true });

      expect(card()).withContext('the card').not.toBeNull();
      expect(card()!.textContent).toContain('about.install.cardTitle');
      expect(card()!.textContent).toContain('about.install.promptDescription');
      expect(steps()).withContext('no iOS steps beside a prompt').toEqual([]);
      expect(installButton()?.textContent).toContain('about.install.button');

      installButton()!.click();

      expect(mockPwa.promptInstall).toHaveBeenCalledTimes(1);
    });

    it('leaves once the prompt is spent: the browser hands over a new one when it will ask again', () => {
      render({ canPromptInstall: true });

      installButton()!.click();
      fixture.detectChanges();

      expect(card()).toBeNull();
    });

    it('hands focus on to the feedback button as it leaves, rather than dropping it on the page', () => {
      render({ canPromptInstall: true });
      installButton()!.focus();

      installButton()!.click();
      fixture.detectChanges();

      expect(card()).withContext('the card left').toBeNull();
      expect(document.activeElement)
        .toBe((fixture.nativeElement as HTMLElement).querySelector('.feedback-button'));
    });

    it('lists the Home Screen steps on iOS, in order, with no button to press', () => {
      render({ isIOS: true });

      expect(card()).withContext('the card').not.toBeNull();
      expect(card()!.textContent).toContain('about.install.iosDescription');
      expect(card()!.querySelector('ol.install-steps')).withContext('an ordered list').not.toBeNull();
      expect(steps().map(step => step.textContent?.trim())).toEqual([
        'about.install.iosStepShare',
        'about.install.iosStepAdd',
        'about.install.iosStepConfirm',
      ]);
      expect(installButton()).toBeNull();
    });

    it('shows no card once the app runs installed', () => {
      render({ canPromptInstall: true, isIOS: true, isStandalone: true });

      expect(card()).toBeNull();
    });

    it('shows no card in the native app, whatever the web layer reports', () => {
      spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
      fixture = TestBed.createComponent(AboutComponent);

      render({ canPromptInstall: true, isIOS: true });

      expect(card()).toBeNull();
    });

    it('shows no card where the browser offers neither, as Firefox and desktop Safari do', () => {
      render({});

      expect(card()).toBeNull();
    });

    /**
     * Each state that shows a card, and what holds its words apart from the
     * glyph beside them: the title, the body, and the button's label or the
     * steps. Material projects a button's glyph outside its label, and Karma
     * serves no icon font, so axe would read the glyph's ligature as text.
     */
    const SHOWN: Readonly<Record<string, { state: Parameters<typeof render>[0]; words: readonly string[] }>> = {
      prompt: {
        state: { canPromptInstall: true },
        words: ['.welcome-title', 'p.welcome-body', '.install-button .mdc-button__label'],
      },
      ios: {
        state: { isIOS: true },
        words: ['.welcome-title', 'p.welcome-body', '.install-steps li'],
      },
    };

    for (const [name, { state, words }] of Object.entries(SHOWN)) {
      for (const scheme of AUDIT_SCHEMES) {
        it(`passes the axe sweep over the ${name} card and scores the words of each part, in the ${scheme} scheme`, async () => {
          render(state);
          const shown = card();
          expect(shown).withContext(`the ${name} card under audit`).not.toBeNull();
          if (!shown) return;

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            fixture.detectChanges();
            const results = await runAxe(shown);
            expect(summarizeViolations(results)).toEqual([]);
            expect(results.incomplete.map(result => result.id))
              .withContext('contrast left undecided somewhere on the card')
              .not.toContain('color-contrast');
            await expectEachContrastScored(words.flatMap(part => {
              const nodes = [...shown.querySelectorAll(part)];
              expect(nodes.length).withContext(`${part} is on the card`).toBeGreaterThan(0);
              return nodes.map((node, i) => [node, `${part} ${i + 1}`] as const);
            }));
          });
        });
      }
    }
  });

  it('renders the feedback card with its open button', () => {
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('.feedback-card');
    expect(card).toBeTruthy();
    expect(card.querySelector('.feedback-button')).toBeTruthy();
  });

  it('opens the feedback dialog from the card button', () => {
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.feedback-button') as HTMLButtonElement).click();
    expect(mockDialog.open).toHaveBeenCalledWith(FeedbackDialogComponent);
  });

  it('shows the empty note when nothing was sent', () => {
    fixture.detectChanges();
    const note = fixture.nativeElement.querySelector('.feedback-note');
    expect(note?.textContent).toContain('about.feedback.historyEmpty');
  });

  it('lists sent entries with their category and message', () => {
    const entry: FeedbackEntry = {
      id: 'f1',
      userId: 'user-1',
      category: 'idea',
      message: 'a widget would be nice',
      appVersion: packageJson.version,
      platform: 'web',
      locale: 'en',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    mockFeedback.watchOwn.and.returnValue(of([entry]));

    fixture = TestBed.createComponent(AboutComponent);
    fixture.detectChanges();

    const item = fixture.nativeElement.querySelector('.feedback-item');
    expect(item).toBeTruthy();
    expect(item.querySelector('.feedback-item-category')?.textContent)
      .toContain('about.feedback.categoryIdea');
    expect(item.querySelector('.feedback-item-message')?.textContent)
      .toContain('a widget would be nice');
    expect(item.querySelector('.feedback-item-date')?.textContent).toContain('2026-08-15');
  });

  describe("a sent entry's delete glyph, as the text size grows", () => {
    const sent: FeedbackEntry = {
      id: 'f1',
      userId: 'user-1',
      category: 'idea',
      message: 'a widget would be nice',
      appVersion: packageJson.version,
      platform: 'web',
      locale: 'en',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    const button = () => (fixture.nativeElement as HTMLElement).querySelector('.feedback-item-delete') as HTMLElement;
    const glyph = () => button().querySelector('mat-icon') as HTMLElement;

    beforeEach(() => {
      mockFeedback.watchOwn.and.returnValue(of([sent]));
      fixture = TestBed.createComponent(AboutComponent);
      fixture.detectChanges();
    });

    it('draws it in an 18px square at the default text size and 1.3 times it at Extra large', () => {
      expectGlyphSquare(glyph(), 18, 'default text size');

      atExtraLarge(fixture);

      expectGlyphSquare(glyph(), 23.4, 'Extra large');
    });

    it('keeps the delete button its 32px square at Extra large, the glyph whole in its middle', () => {
      const atDefault = overflowOf(button());

      atExtraLarge(fixture);

      const box = button().getBoundingClientRect();
      expect([box.width, box.height]).withContext("the button's box, px").toEqual([32, 32]);
      expectIconHeld(button(), glyph(), 'Extra large', atDefault);
      expectIconCentred(button(), glyph(), 'Extra large');
    });
  });

  describe('deleting an entry', () => {
    const entry: FeedbackEntry = {
      id: 'f1',
      userId: 'user-1',
      category: 'bug',
      message: 'the chart is upside down',
      appVersion: packageJson.version,
      platform: 'web',
      locale: 'en',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    function renderWithEntry(): void {
      mockFeedback.watchOwn.and.returnValue(of([entry]));
      fixture = TestBed.createComponent(AboutComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    function answerConfirm(confirmed: boolean): void {
      mockDialog.open.and.returnValue({
        afterClosed: () => of(confirmed),
      } as ReturnType<MatDialog['open']>);
    }

    it('offers a delete control on every row', () => {
      renderWithEntry();

      const button = fixture.nativeElement.querySelector('.feedback-item-delete');
      expect(button).toBeTruthy();
      expect(button.getAttribute('aria-label'))
        .toBe('about.feedback.deleteLabelDated:{"position":1,"category":"about.feedback.categoryBug","date":"2026-08-15"}');
    });

    it('deletes the entry once the confirm is accepted', () => {
      renderWithEntry();
      answerConfirm(true);

      (fixture.nativeElement.querySelector('.feedback-item-delete') as HTMLElement).click();

      expect(mockFeedback.delete).toHaveBeenCalledWith('f1');
    });

    it('leaves the entry alone when the confirm is cancelled', () => {
      renderWithEntry();
      answerConfirm(false);

      (fixture.nativeElement.querySelector('.feedback-item-delete') as HTMLElement).click();

      expect(mockFeedback.delete).not.toHaveBeenCalled();
    });

    it('tells the user the sent mail is not recalled', () => {
      renderWithEntry();
      answerConfirm(false);

      (fixture.nativeElement.querySelector('.feedback-item-delete') as HTMLElement).click();

      const data = mockDialog.open.calls.mostRecent().args[1]?.data as { message: string };
      expect(data.message).toBe('about.feedback.deleteMessage');
    });

    describe('two entries of one category', () => {
      const NAMES = {
        en: ['Delete feedback 1 (Bug, 2026-08-15)', 'Delete feedback 2 (Bug, 2026-08-09)', 'Delete feedback 3 (Bug)'],
        ja: [
          '1番目のフィードバック（不具合、2026-08-15）を削除',
          '2番目のフィードバック（不具合、2026-08-09）を削除',
          '3番目のフィードバック（不具合）を削除',
        ],
        tc: ['刪除第 1 則意見回饋（錯誤回報，2026-08-15）', '刪除第 2 則意見回饋（錯誤回報，2026-08-09）', '刪除第 3 則意見回饋（錯誤回報）'],
      } as const;

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`name their deletes apart by the day each was sent, and one not yet stamped by its place and category alone, in ${locale}`, () => {
          const t = catalogTranslator(locale, { strict: true });
          const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
          translation.t.and.callFake(catalogTranslator(locale));
          const dateFormat = TestBed.inject(DateFormatService) as jasmine.SpyObj<DateFormatService>;
          dateFormat.formatDate.and.callFake(stamp => (stamp as Timestamp).toDate().toISOString().slice(0, 10));
          const sentOn = (day: number) => Timestamp.fromDate(new Date(Date.UTC(2026, 7, day, 12)));
          mockFeedback.watchOwn.and.returnValue(of([
            { ...entry, id: 'f1', createdAt: sentOn(15) },
            { ...entry, id: 'f2', createdAt: sentOn(9) },
            { ...entry, id: 'f3', createdAt: undefined },
          ]));
          fixture = TestBed.createComponent(AboutComponent);
          fixture.detectChanges();

          const names = Array.from(fixture.nativeElement.querySelectorAll('.feedback-item-delete'))
            .map(button => accessibleName(button as HTMLElement));
          const category = t('about.feedback.categoryBug');
          expect(names).toEqual([
            t('about.feedback.deleteLabelDated', { position: 1, category, date: '2026-08-15' }),
            t('about.feedback.deleteLabelDated', { position: 2, category, date: '2026-08-09' }),
            t('about.feedback.deleteLabel', { position: 3, category }),
          ]);
          expect(names).withContext('the words a reader hears').toEqual([...NAMES[locale]]);
          expect(new Set(names).size).withContext('no two alike').toBe(3);
        });
      }
    });

    describe('saying what was deleted', () => {
      const WORDS = {
        en: { dated: 'Feedback of 2026-08-15 deleted', undated: 'Feedback deleted', failed: "Couldn't delete your feedback" },
        ja: {
          dated: '2026-08-15のフィードバックを削除しました。',
          undated: 'フィードバックを削除しました。',
          failed: 'フィードバックを削除できませんでした。',
        },
        tc: { dated: '已刪除2026-08-15的意見回饋。', undated: '已刪除意見回饋。', failed: '無法刪除意見回饋。' },
      } as const;

      /** Renders `listed`, presses its first delete with the confirm answered, and lets the delete settle. */
      async function deleteFirst(listed: FeedbackEntry, confirmed = true): Promise<void> {
        mockFeedback.watchOwn.and.returnValue(of([listed]));
        fixture = TestBed.createComponent(AboutComponent);
        fixture.detectChanges();
        answerConfirm(confirmed);
        (fixture.nativeElement.querySelector('.feedback-item-delete') as HTMLElement).click();
        await fixture.whenStable();
      }

      it('a confirmed delete raises one success with the day the entry was sent, and only once it has landed', async () => {
        let land!: () => void;
        mockFeedback.delete.and.returnValue(new Promise<void>(resolve => (land = resolve)));
        await deleteFirst(entry);
        expect(notifications.success).withContext('while the delete is out').not.toHaveBeenCalled();

        land();
        await fixture.whenStable();

        expect(notifications.success).toHaveBeenCalledOnceWith(echoTranslation('about.feedback.deleted', { date: '2026-08-15' }));
        expect(notifications.error).not.toHaveBeenCalled();
      });

      it('an entry not yet stamped is said to be deleted with no day', async () => {
        await deleteFirst({ ...entry, createdAt: undefined });

        expect(notifications.success).toHaveBeenCalledOnceWith('about.feedback.deletedUndated');
      });

      it('a delete that fails raises the error and no success', async () => {
        mockFeedback.delete.and.rejectWith(new Error('permission-denied'));

        await deleteFirst(entry);

        expect(notifications.error).toHaveBeenCalledOnceWith('about.feedback.deleteFailed');
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('a delete a shut-down client refuses says to reload (#675)', async () => {
        mockFeedback.delete.and.rejectWith(new ClientShutDownError());

        await deleteFirst(entry);

        expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('a declined confirm raises nothing', async () => {
        await deleteFirst(entry, false);

        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.error).not.toHaveBeenCalled();
      });

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`reads the three notices from the catalog, in ${locale}`, async () => {
          const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
          translation.t.and.callFake(catalogTranslator(locale));
          await deleteFirst(entry);
          fixture.componentInstance.deleteFeedback({ ...entry, createdAt: undefined });
          await fixture.whenStable();
          mockFeedback.delete.and.rejectWith(new Error('permission-denied'));
          fixture.componentInstance.deleteFeedback(entry);
          await fixture.whenStable();

          expect(notifications.success.calls.allArgs()).toEqual([[WORDS[locale].dated], [WORDS[locale].undated]]);
          expect(notifications.error.calls.allArgs()).toEqual([[WORDS[locale].failed]]);
        });
      }
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names each delete by its entry's place, category and day in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        mockFeedback.watchOwn.and.returnValue(of([entry, { ...entry, id: 'f2', category: 'idea' }]));
        fixture = TestBed.createComponent(AboutComponent);
        fixture.detectChanges();

        const names = Array.from(fixture.nativeElement.querySelectorAll('.feedback-item-delete'))
          .map(button => accessibleName(button as HTMLElement));
        expect(names).toEqual([
          t('about.feedback.deleteLabelDated', { position: 1, category: t('about.feedback.categoryBug'), date: '2026-08-15' }),
          t('about.feedback.deleteLabelDated', { position: 2, category: t('about.feedback.categoryIdea'), date: '2026-08-15' }),
        ]);
      });
    }
  });

  describe("the page's name, which the sidebar, the command palette and the data hub repeat (real template)", () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names what the page is about, not a particle with nothing before it, and the other places name it alike, in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        fixture = TestBed.createComponent(AboutComponent);
        fixture.detectChanges();

        const title = (fixture.nativeElement.querySelector('h1') as HTMLElement).textContent?.trim() ?? '';
        expect(title).withContext('the h1 reads the page title').toBe(t('about.title'));
        expect(title).withContext(`"${title}" opens on について, a particle that needs a noun before it`).not.toMatch(/^について/);
        expect(t('nav.about')).withContext('the sidebar and the palette name the page as its h1 does').toBe(title);
        expect(t('data.kinds.feedback.description'))
          .withContext("the data hub's feedback row names the page as its h1 does")
          .toContain(title);
      });
    }
  });

  describe('colours, as painted', () => {
    const THEMES = ['light', 'dark'] as const;

    function renderDonateCard(): HTMLElement {
      spyOn(Capacitor, 'isNativePlatform').and.returnValue(false);
      fixture = TestBed.createComponent(AboutComponent);
      fixture.detectChanges();
      const card = (fixture.nativeElement as HTMLElement).querySelector('.donate-card') as HTMLElement;
      expect(card).withContext('the donate card').toBeTruthy();
      return card;
    }

    it("paints a sent entry's category in --color-primary-text, at AA on its chip, in both themes", () => {
      mockFeedback.watchOwn.and.returnValue(
        of([
          {
            id: 'f1',
            userId: 'user-1',
            category: 'idea',
            message: 'a widget would be nice',
            appVersion: packageJson.version,
            platform: 'web',
            locale: 'en',
            createdAt: Timestamp.now(),
            updatedAt: Timestamp.now(),
          } as FeedbackEntry,
        ])
      );
      fixture = TestBed.createComponent(AboutComponent);
      fixture.detectChanges();
      const chip = (fixture.nativeElement as HTMLElement).querySelector('.feedback-item-category');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(chip, '--color-primary-text', `${theme} entry category`);
        });
      }
    });

    it('paints the donate badge glyph in --text-inverse, at AA on its accent bubble, in both themes', () => {
      const card = renderDonateCard();
      const bubble = card.querySelector('.donate-icon') as HTMLElement;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(getComputedStyle(bubble).backgroundColor)
            .withContext(`${theme} bubble`)
            .toBe(tokenValue('--color-accent', 'background-color'));
          expectPainted(bubble.querySelector('mat-icon'), '--text-inverse', `${theme} donate glyph`);
        });
      }
    });

    it('tints the donate card from accent to primary over the card, edged in the accent, its copy at AA at both ends, in both themes', () => {
      const card = renderDonateCard();
      const ends = {
        start: 'color-mix(in srgb, var(--color-accent) 10%, var(--surface-card))',
        end: 'color-mix(in srgb, var(--color-primary) 10%, var(--surface-card))',
      };

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          const style = getComputedStyle(card);
          expect(style.backgroundImage)
            .withContext(`${theme} tint`)
            .toBe(computedAs(`linear-gradient(135deg, ${ends.start}, ${ends.end})`, 'background-image'));
          expect(style.borderTopColor)
            .withContext(`${theme} edge`)
            .toBe(computedAs('color-mix(in srgb, var(--color-accent) 20%, transparent)', 'border-top-color'));

          for (const [name, end] of Object.entries(ends)) {
            card.style.setProperty('background', end);
            try {
              const at = `${theme}, at the ${name}`;
              expectPainted(card.querySelector('.donate-title'), '--text-primary', `${at}: title`);
              expectPainted(card.querySelector('.donate-description'), '--text-secondary', `${at}: description`);
            } finally {
              card.style.removeProperty('background');
            }
          }
        });
      }
    });

    it("draws the donate card's one edge, its own border, at 3:1 over both stops and the page under high contrast, and as it was in light and dark", () => {
      const card = renderDonateCard();
      const was = 'color-mix(in srgb, var(--color-accent) 20%, transparent)';
      const ends = [
        'color-mix(in srgb, var(--color-accent) 10%, var(--surface-card))',
        'color-mix(in srgb, var(--color-primary) 10%, var(--surface-card))',
      ];
      withAppCascade(() => {
        for (const { name, classes } of PALETTES) {
          inPalette(classes, () => {
            expect(getComputedStyle(card, '::after').borderTopColor)
              .withContext(`${name}: Material's edge stays off, so the card shows one`)
              .toBe('rgba(0, 0, 0, 0)');
            const border = getComputedStyle(card).borderTopColor;
            if (!classes.includes('high-contrast')) {
              expect(border).withContext(`${name}: the border as it was`).toBe(computedAs(was, 'border-top-color'));
              return;
            }
            expect(border).withContext(`${name}: the border`).toBe(tokenValue('--border-primary', 'border-top-color'));
            const edge = channels(border);
            expect(edge.alpha).withContext(`${name}: the border is opaque`).toBe(1);
            expect(ratio(edge.rgb, paintedBackground(fixture.nativeElement as HTMLElement)))
              .withContext(`${name}: the border against the page`)
              .toBeGreaterThanOrEqual(3);
            for (const end of ends) {
              card.style.setProperty('background', end);
              try {
                expect(ratio(edge.rgb, paintedBackground(card)))
                  .withContext(`${name}: the border against ${end}`)
                  .toBeGreaterThanOrEqual(3);
              } finally {
                card.style.removeProperty('background');
              }
            }
          });
        }
      });
    });
  });
});

describe("AboutComponent, focus after a sent entry's delete, confirmed in the app's own confirm, takes its row and the delete focus went back to off the list (real template)", () => {
  let fixture: ComponentFixture<AboutComponent>;
  let sent: Subject<FeedbackEntry[]>;
  let deleteEntry: jasmine.Spy;

  /** A sent entry whose message is `message`. */
  function entry(id: string, message: string): FeedbackEntry {
    return {
      id,
      userId: 'user-1',
      category: 'bug',
      message,
      appVersion: packageJson.version,
      platform: 'web',
      locale: 'en',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  }

  const chart = entry('f1', 'the chart is upside down');
  const widget = entry('f2', 'a widget would be nice');
  const dates = entry('f3', 'the dates read oddly');

  const el = () => fixture.nativeElement as HTMLElement;

  /** The page with these entries sent. */
  function render(list: FeedbackEntry[]): void {
    fixture = TestBed.createComponent(AboutComponent);
    fixture.detectChanges();
    answer(list);
  }

  /** The entries' listener answers with `list`, as Firestore's does at once for a delete made here. */
  function answer(list: FeedbackEntry[]): void {
    sent.next(list);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** The delete of the entry whose message is `message`. */
  function deleteOf(message: string): HTMLElement {
    const row = Array.from(el().querySelectorAll<HTMLElement>('.feedback-item'))
      .find(each => each.querySelector('.feedback-item-message')?.textContent?.trim() === message);
    expect(row).withContext(`the row of "${message}"`).toBeDefined();
    return row!.querySelector<HTMLElement>('.feedback-item-delete')!;
  }

  /**
   * Presses the delete of the entry whose message is `message` and then the
   * confirm's Delete. A synthetic click moves no focus, so the delete is
   * focused first, as a press focuses it; the confirm gives focus back to
   * it while its row is still listed.
   */
  async function confirmDeleteOf(message: string, id: string): Promise<void> {
    const dialog = TestBed.inject(MatDialog);
    const button = deleteOf(message);
    button.focus();
    button.click();
    fixture.detectChanges();
    TestBed.tick();
    const ref = dialog.openDialogs[dialog.openDialogs.length - 1];
    expect(ref).withContext('the confirm').toBeDefined();
    await firstValueFrom(ref.afterOpened());
    expect(document.getElementById(ref.id)?.contains(document.activeElement))
      .withContext('focus, in the confirm')
      .toBeTrue();
    const closed = firstValueFrom(ref.afterClosed());
    document.getElementById(ref.id)!.querySelectorAll<HTMLElement>('mat-dialog-actions button')[1].click();
    TestBed.tick();
    expect(await closed).withContext('the delete, confirmed').toBeTrue();
    fixture.detectChanges();
    TestBed.tick();

    expect(deleteEntry).toHaveBeenCalledOnceWith(id);
    expect(document.activeElement)
      .withContext("focus, back on the entry's delete while its row is listed")
      .toBe(button);
  }

  beforeEach(async () => {
    sent = new Subject<FeedbackEntry[]>();
    deleteEntry = jasmine.createSpy('delete').and.resolveTo();
    const dateFormat = jasmine.createSpyObj<DateFormatService>('DateFormatService', ['formatDate']);
    dateFormat.formatDate.and.returnValue('2026-08-15');

    await TestBed.configureTestingModule({
      imports: [AboutComponent],
      providers: [
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: FeedbackService, useValue: { watchOwn: () => sent.asObservable(), delete: deleteEntry } },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info']),
        },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: OnboardingService, useValue: jasmine.createSpyObj<OnboardingService>('OnboardingService', ['show']) },
        { provide: AuthService, useValue: { userId: () => 'user-1' } },
        {
          provide: PwaService,
          useValue: {
            canPromptInstall: signal(false),
            isIOS: signal(false),
            isStandalone: signal(false),
            promptInstall: jasmine.createSpy('promptInstall'),
          },
        },
        provideAppDialogs(),
        provideRouter([]),
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  afterEach(closeEveryDialog);

  it('hands focus to the delete of the entry now in its place', async () => {
    render([chart, widget, dates]);

    await confirmDeleteOf('a widget would be nice', 'f2');
    answer([chart, dates]);

    expect(document.activeElement).withContext('the delete of the dates entry').toBe(deleteOf('the dates read oddly'));
  });

  it('hands focus to the delete of the entry before it when the last entry goes', async () => {
    render([chart, widget, dates]);

    await confirmDeleteOf('the dates read oddly', 'f3');
    answer([chart, widget]);

    expect(document.activeElement).withContext('the delete of the widget entry').toBe(deleteOf('a widget would be nice'));
  });

  it("hands focus to the card's Send feedback when the only entry goes", async () => {
    render([chart]);

    await confirmDeleteOf('the chart is upside down', 'f1');
    answer([]);

    expect(el().querySelector('.feedback-note')?.textContent).withContext('the empty note').toContain('about.feedback.historyEmpty');
    expect(document.activeElement).withContext('Send feedback').toBe(el().querySelector('.feedback-button'));
  });

  it('leaves focus the reader has moved on before the row goes where they put it', async () => {
    render([chart, widget, dates]);

    await confirmDeleteOf('a widget would be nice', 'f2');
    const send = el().querySelector<HTMLElement>('.feedback-button')!;
    send.focus();
    answer([chart, dates]);

    expect(document.activeElement).withContext('Send feedback, where the reader put focus').toBe(send);
  });
});

describe('AboutComponent, a link that names the feedback card (real template)', () => {
  let fixture: ComponentFixture<AboutComponent>;
  let claim: jasmine.Spy;
  let scroll: jasmine.Spy;

  const build = async (params: Record<string, string>): Promise<void> => {
    claim = jasmine.createSpy('claim');
    await TestBed.configureTestingModule({
      imports: [AboutComponent],
      providers: [
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: FeedbackService, useValue: { watchOwn: () => of([]), delete: () => Promise.resolve() } },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info']),
        },
        { provide: DateFormatService, useValue: { formatDate: () => '2026-08-15' } },
        { provide: OnboardingService, useValue: { show: () => undefined } },
        { provide: AuthService, useValue: { userId: () => 'user-1' } },
        {
          provide: PwaService,
          useValue: {
            canPromptInstall: signal(false),
            isIOS: signal(false),
            isStandalone: signal(false),
            promptInstall: () => Promise.resolve(),
          },
        },
        { provide: AccessibilityService, useValue: { reducedMotion: signal(false) } },
        { provide: PageArrivalService, useValue: { claim } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(params) } } },
        provideNoMotion(),
      ],
    }).compileComponents();

    scroll = spyOn(HTMLElement.prototype, 'scrollIntoView');
    fixture = TestBed.createComponent(AboutComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    TestBed.tick();
  };

  const sendFeedback = (): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.feedback-button')!;

  afterEach(() => {
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
  });

  it("lands on the card's Send feedback, scrolled to the top of the view and holding focus", async () => {
    await build({ section: 'feedback' });

    expect(document.activeElement).toBe(sendFeedback());
    expect(scroll.calls.mostRecent()?.object as HTMLElement | null | undefined).toBe(sendFeedback());
    expect(scroll.calls.mostRecent()?.args).toEqual([{ block: 'start', behavior: 'smooth' }]);
  });

  it('claims the arrival so the page heading does not take focus back', async () => {
    await build({ section: 'feedback' });

    expect(claim).toHaveBeenCalledTimes(1);
  });

  it('opens in its usual shape, claims nothing and lands nowhere for a section it does not have', async () => {
    await build({ section: 'nonsense' });

    expect(claim).not.toHaveBeenCalled();
    expect(scroll).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(sendFeedback());
  });
});
