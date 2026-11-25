import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { MatDialog } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { of } from 'rxjs';
import { AboutComponent } from './about.component';
import { FeedbackDialogComponent } from './feedback-dialog/feedback-dialog.component';
import { AuthService } from '../../core/services/auth.service';
import { DateFormatService } from '../../core/services/date-format.service';
import { FeedbackService } from '../../core/services/feedback.service';
import { OnboardingService } from '../../core/services/onboarding.service';
import { PwaService } from '../../core/services/pwa.service';
import { ThemeService } from '../../core/services/theme.service';
import { TranslationService } from '../../core/services/translation.service';
import { FeedbackEntry } from '../../models';
import {
  AUDIT_SCHEMES,
  accessibleName,
  catalogTranslator,
  computedAs,
  echoTranslation,
  expectEachContrastScored,
  expectPainted,
  provideNoMotion,
  runAxe,
  settleAnimations,
  summarizeViolations,
  textLines,
  tokenValue,
  withScheme,
  withTheme,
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
    const dateFormat = jasmine.createSpyObj<DateFormatService>('DateFormatService', ['formatDate']);
    dateFormat.formatDate.and.returnValue('2026-08-15');
    mockOnboarding = jasmine.createSpyObj<OnboardingService>('OnboardingService', ['show']);
    // A browser with nothing to offer by default: no held prompt, not iOS,
    // not installed.
    mockPwa = {
      canPromptInstall: signal(false),
      isIOS: signal(false),
      isStandalone: signal(false),
      promptInstall: jasmine.createSpy('promptInstall'),
    };
    // As the service does: an event prompts once, so it is let go.
    mockPwa.promptInstall.and.callFake(async () => mockPwa.canPromptInstall.set(false));

    await TestBed.configureTestingModule({
      imports: [AboutComponent],
      providers: [
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: mockDialog },
        { provide: FeedbackService, useValue: mockFeedback },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: OnboardingService, useValue: mockOnboarding },
        { provide: AuthService, useValue: { userId: () => 'user-1' } },
        { provide: PwaService, useValue: mockPwa },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AboutComponent);
    component = fixture.componentInstance;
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

  /**
   * styles.scss grows a Material button to fit its content and its padding
   * (min-height: fit-content), so a block padding a component gives one
   * becomes height. 12 px above and below the donate button's label would
   * make it 48 px where Material draws 40. It pads only its inline sides, so
   * the rule's 4 px applies: a 24 px line plus 8 is 32 px at the default
   * scale, and 31.2 plus 8 is 39.2 at Extra large, each inside Material's 40.
   *
   * The face is pinned as docs/testing.md *Karma serves no fonts* says.
   */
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

  /**
   * The card is the unconditional replay path (ADR 0072 covers the
   * first-run gate itself) — no shouldShow check on this button, since a
   * user reaching for the card is deliberately asking to see it again.
   */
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

  /**
   * Three states: the browser's own prompt where it handed one over, the
   * Home Screen steps on iOS, which has no prompt, and no card at all once
   * the app is installed or where the browser offers neither (#446).
   */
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

    // Each part's pass is read back to its words (expectEachContrastScored):
    // one pass over the whole card held color-contrast as soon as any one
    // node there cleared it, whether or not the rest were measured. That pass
    // still guards the text outside the listed parts: none of it may be left
    // undecided. The scheme is forced through the real ThemeService
    // (withScheme), not just stamped as classes.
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

  /**
   * The rules always permitted an owner delete; the list never offered one
   * (#306, ADR 0056).
   */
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
        .toBe('about.feedback.deleteLabel:{"position":1,"category":"about.feedback.categoryBug"}');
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

    // The operator was mailed a copy on create and it is not recalled, so
    // the confirm has to say so rather than read like an unsend.
    it('tells the user the sent mail is not recalled', () => {
      renderWithEntry();
      answerConfirm(false);

      (fixture.nativeElement.querySelector('.feedback-item-delete') as HTMLElement).click();

      const data = mockDialog.open.calls.mostRecent().args[1]?.data as { message: string };
      expect(data.message).toBe('about.feedback.deleteMessage');
    });

    /**
     * One delete per sent entry, so a screen reader moving down the list hears
     * which entry each one removes: its place in the list and its category,
     * the two things the row shows before its message.
     */
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names each delete by its entry's place and category in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        mockFeedback.watchOwn.and.returnValue(of([entry, { ...entry, id: 'f2', category: 'idea' }]));
        fixture = TestBed.createComponent(AboutComponent);
        fixture.detectChanges();

        const names = Array.from(fixture.nativeElement.querySelectorAll('.feedback-item-delete'))
          .map(button => accessibleName(button as HTMLElement));
        expect(names).toEqual([
          t('about.feedback.deleteLabel', { position: 1, category: t('about.feedback.categoryBug') }),
          t('about.feedback.deleteLabel', { position: 2, category: t('about.feedback.categoryIdea') }),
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

    // 12px semibold copy on the hover fill, so text's 4.5.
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

    // The badge's glyph is held to text's 4.5 rather than a graphic's 3:1:
    // it is the card's one visual mark.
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

    /**
     * The painted helpers do not see a gradient, so each end of it is laid
     * under the card in turn as a flat fill, and the copy is measured on both.
     */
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
  });
});
