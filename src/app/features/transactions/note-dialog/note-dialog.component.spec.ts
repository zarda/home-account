import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';

import { NoteDialogComponent, NoteDialogData } from './note-dialog.component';
import { NoteTranslationService } from '../../../core/services/note-translation.service';
import { TranslationService } from '../../../core/services/translation.service';
import { NoteTranslation } from '../../../core/services/llm-provider.interface';
import {
  type TranslationStub,
  catalogTranslator,
  createTranslationStub,
  provideNoMotion,
  actionRowLook,
  expectNotStacked,
  expectSharedRow,
  readDialogActions,
  stackedLook,
} from '../../../core/services/testing';

describe('NoteDialogComponent', () => {
  let fixture: ComponentFixture<NoteDialogComponent>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<NoteDialogComponent>>;
  let translate: jasmine.Spy;

  const NOTE = 'おにぎり 150\n緑茶 120';
  const answer: NoteTranslation = { text: 'Rice ball 150\nGreen tea 120', sourceLanguage: 'Japanese' };

  function query(selector: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(selector);
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj<MatDialogRef<NoteDialogComponent>>('MatDialogRef', ['close']);
    translate = jasmine.createSpy('translate').and.resolveTo(answer);

    const translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [NoteDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { note: NOTE, description: 'Family Mart' } },
        {
          provide: NoteTranslationService,
          useValue: {
            available: signal(true),
            translate,
            failureKey: jasmine.createSpy('failureKey').and.returnValue('noteTranslation.failed'),
          },
        },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(NoteDialogComponent);
    fixture.detectChanges();
  });

  it('shows the note under the transaction it belongs to', () => {
    expect(query('.note-subtitle')?.textContent).toContain('Family Mart');
    expect(query('.note-text')?.textContent).toContain('おにぎり 150');
    expect(query('.note-text')?.textContent).toContain('緑茶 120');
  });

  it('keeps the note readable line by line', () => {
    expect(getComputedStyle(query('.note-text')!).whiteSpace).toBe('pre-wrap');
  });

  it('mounts the lens over the note it is reading', () => {
    expect(query('app-note-translation')).not.toBeNull();
    expect(query('.translate-button')).not.toBeNull();
  });

  it('stands the translation in for the original rather than beside it', async () => {
    (query('.translate-button') as HTMLButtonElement).click();
    await settle();

    expect(translate).toHaveBeenCalledOnceWith(NOTE);
    expect(query('.note-text')).withContext('the original steps aside').toBeNull();
    expect(query('.translated-text')?.textContent).toContain('Rice ball 150');

    (query('.show-original-button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(query('.note-text')?.textContent).toContain('おにぎり 150');
  });

  it('closes from the header', () => {
    (query('.dialog-header-close') as HTMLButtonElement).click();

    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('closes from the actions row', () => {
    (query('.close-button') as HTMLButtonElement).click();

    expect(dialogRef.close).toHaveBeenCalled();
  });
});

describe("NoteDialogComponent's subtitle, read in the catalog's words", () => {
  let fixture: ComponentFixture<NoteDialogComponent>;
  let dialogData: NoteDialogData;
  let locale: ReturnType<typeof signal<'en' | 'ja'>>;
  let translation: TranslationStub;

  const say = (language: 'en' | 'ja') => catalogTranslator(language, { strict: true });
  const root = () => fixture.nativeElement as HTMLElement;
  const subtitle = () => root().querySelector('.note-subtitle')?.textContent?.trim();

  beforeEach(async () => {
    locale = signal<'en' | 'ja'>('en');
    translation = createTranslationStub({ t: (key, params) => catalogTranslator(locale())(key, params) });

    await TestBed.configureTestingModule({
      imports: [NoteDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MAT_DIALOG_DATA, useFactory: () => dialogData },
        {
          provide: NoteTranslationService,
          useValue: {
            available: signal(true),
            translate: jasmine.createSpy('translate'),
            failureKey: jasmine.createSpy('failureKey').and.returnValue('noteTranslation.failed'),
          },
        },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  function open(description: string): void {
    dialogData = { note: 'no idea what this was', description };
    fixture = TestBed.createComponent(NoteDialogComponent);
    fixture.detectChanges();
  }

  /** Switches the stub as the service's setLocale does: the catalog, its version, then the locale. */
  function switchTo(next: 'ja'): void {
    locale.set(next);
    translation.translationsVersion.update(version => version + 1);
    translation.currentLocale.set(next);
    fixture.detectChanges();
  }

  for (const blank of ['', '   ']) {
    it(`names a transaction whose description is ${JSON.stringify(blank)} by the list's words`, () => {
      open(blank);

      expect(subtitle()).toBe(say('en')('transactions.untitledRow'));
    });
  }

  it('still names a titled transaction by its description (pin)', () => {
    open('Family Mart');

    expect(subtitle()).toBe('Family Mart');
  });

  for (const blank of ['', '   ']) {
    it(`follows a language switch made while the note is open, for ${JSON.stringify(blank)} (pin)`, () => {
      open(blank);
      expect(subtitle()).withContext('in en').toBe(say('en')('transactions.untitledRow'));

      switchTo('ja');

      expect(root().querySelector('.dialog-header-text')?.textContent)
        .withContext('the header, which the pipe redraws')
        .toContain(say('ja')('transactions.note'));
      expect(subtitle()).withContext('in ja, with the note still open').toBe(say('ja')('transactions.untitledRow'));
    });
  }

  it('gives its lone action the shared row, and leaves it unstacked and unstretched under the phone rule', async () => {
    await readDialogActions(NoteDialogComponent, { data: { note: 'no idea what this was', description: 'Family Mart' } }, container => {
      expectSharedRow(actionRowLook(container), 'the note');
      expectNotStacked(stackedLook(container), 'the note');
    });
  });

  it('its Close is a text button, and no button of its row is filled', async () => {
    await readDialogActions(NoteDialogComponent, { data: { note: 'no idea what this was', description: 'Family Mart' } }, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['text']);
    });
  });
});
