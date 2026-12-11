import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslationService } from '../translation.service';
import { LocaleFormatService } from '../locale-format.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { LocaleDatePipe } from '../../../shared/pipes/locale-date.pipe';
import { LocaleNumberPipe } from '../../../shared/pipes/locale-number.pipe';
import { createTranslationStub, createLocaleFormatStub, echoKey, echoTranslation } from './translation-stub';
import en from '../../../../assets/i18n/en.json';

describe('createTranslationStub', () => {
  it('echoes the key', () => {
    expect(createTranslationStub().t('settings.title')).toBe('settings.title');
  });

  it('echoes the params beside the key when there are any', () => {
    expect(createTranslationStub().t('goals.remaining', { count: 3 })).toBe('goals.remaining:{"count":3}');
  });

  it('answers the separator with en\'s own stop', () => {
    expect(createTranslationStub().t('common.sentenceSeparator')).toBe('. ');
    expect(createTranslationStub().t('common.sentenceSeparator')).toBe(en.common.sentenceSeparator);
  });

  it('exposes currentLocale and translationsVersion as readable signals', () => {
    const stub = createTranslationStub();

    expect(stub.currentLocale()).toBe('en');
    expect(stub.translationsVersion()).toBe(0);
  });

  it('answers the language last asked for as the language on screen, and follows a change to it', () => {
    const stub = createTranslationStub();

    expect(stub.requestedLocale()).toBe('en');
    stub.currentLocale.set('ja');
    expect(stub.requestedLocale()).toBe('ja');
  });

  it('answers the language last asked for as an overridden currentLocale, and follows a change to it', () => {
    const currentLocale = signal('ja');
    const stub = createTranslationStub({ currentLocale });

    expect(stub.requestedLocale()).toBe('ja');
    currentLocale.set('tc');
    expect(stub.requestedLocale()).toBe('tc');
  });

  it('takes an override for a single key without losing the signals', () => {
    const stub = createTranslationStub({ t: (key: string) => (key === 'a.b' ? 'Pinned' : key) });

    expect(stub.t('a.b')).toBe('Pinned');
    expect(stub.t('c.d')).toBe('c.d');
    expect(stub.currentLocale()).toBe('en');
  });
});

describe('echoTranslation and echoKey', () => {
  it('answer the sentence separator with en\'s own, and echo every other key', () => {
    expect(echoTranslation('common.sentenceSeparator')).toBe(en.common.sentenceSeparator);
    expect(echoKey('common.sentenceSeparator')).toBe(en.common.sentenceSeparator);
    expect(echoTranslation('goals.remaining', { count: 3 })).toBe('goals.remaining:{"count":3}');
    expect(echoTranslation('settings.title')).toBe('settings.title');
    expect(echoKey('settings.title')).toBe('settings.title');
  });

  it('answer the list separator with en\'s own comma, so a joined list reads as en', () => {
    expect(en.common.listSeparator).toBe(', ');
    expect(echoTranslation('common.listSeparator')).toBe(', ');
    expect(echoKey('common.listSeparator')).toBe(', ');
  });

  it('answer the quoted name with en\'s own, the name bare, and echo its key when no name comes', () => {
    expect(en.common.quotedName).toBe('{{name}}');
    expect(echoTranslation('common.quotedName', { name: 'Cafe' })).toBe('Cafe');
    expect(echoTranslation('common.quotedName')).toBe('common.quotedName');
    expect(echoKey('common.quotedName')).toBe('common.quotedName');
  });
});

describe('createLocaleFormatStub', () => {
  it('formats a Date as its ISO day', () => {
    expect(createLocaleFormatStub().formatDate(new Date('2026-03-04T10:00:00Z'))).toBe('2026-03-04');
  });

  it('formats a Firestore-shaped value through its toDate', () => {
    const stamp = { toDate: () => new Date('2026-03-04T10:00:00Z') };

    expect(createLocaleFormatStub().formatDate(stamp)).toBe('2026-03-04');
  });

  it('formats an absent or unparseable value as the empty string', () => {
    const stub = createLocaleFormatStub();

    expect(stub.formatDate(null)).toBe('');
    expect(stub.formatDate(undefined)).toBe('');
    expect(stub.formatDate('not a date')).toBe('');
    expect(stub.formatNumber(null)).toBe('');
    expect(stub.formatNumber(Number.NaN)).toBe('');
  });

  it('orders a range whose sides arrive swapped', () => {
    const stub = createLocaleFormatStub();

    expect(stub.formatRange(new Date('2026-03-09'), new Date('2026-03-01'))).toBe('2026-03-01–2026-03-09');
  });

  it('formats a number as its own digits', () => {
    expect(createLocaleFormatStub().formatNumber(1234.5)).toBe('1234.5');
  });

  it('formats a time as its UTC hour and minute, and an absent one as the empty string', () => {
    const stub = createLocaleFormatStub();

    expect(stub.formatTime(new Date('2026-03-04T09:05:00Z'))).toBe('09:05');
    expect(stub.formatTime({ toDate: () => new Date('2026-03-04T21:30:00Z') })).toBe('21:30');
    expect(stub.formatTime(null)).toBe('');
    expect(stub.formatTime('not a date')).toBe('');
  });

  it('formats a file size as its byte count, and an absent one as nothing', () => {
    const stub = createLocaleFormatStub();

    expect(stub.formatFileSize(2048)).toBe('2048 B');
    expect(stub.formatFileSize(undefined)).toBe('');
  });

  it('formats a share as its rounded whole number and a percent sign, the under-one words for a sliver, and an absent one as nothing', () => {
    const stub = createLocaleFormatStub();

    expect(stub.formatShare(12.4)).toBe('12%');
    expect(stub.formatShare(0)).toBe('0%');
    expect(stub.formatShare(0.2)).toBe(en.common.shareUnderOne);
    expect(stub.formatShare(null)).toBe('');
    expect(stub.formatShare(Number.NaN)).toBe('');
  });
});

@Component({
  standalone: true,
  imports: [TranslatePipe, LocaleDatePipe, LocaleNumberPipe],
  template: `
    <span class="key">{{ 'settings.title' | translate }}</span>
    <span class="params">{{ 'goals.remaining' | translate: { count: count() } }}</span>
    <span class="date">{{ day | localeDate }}</span>
    <span class="number">{{ 42.5 | localeNumber }}</span>
  `,
})
class StubHost {
  readonly count = signal(1);
  readonly day = new Date('2026-03-04T10:00:00Z');
}

describe('the stubs under a rendered template', () => {
  it('renders every pipe the stubs serve', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
      ],
    });

    const fixture = TestBed.createComponent(StubHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.key')?.textContent?.trim()).toBe('settings.title');
    expect(el.querySelector('.params')?.textContent?.trim()).toBe('goals.remaining:{"count":1}');
    expect(el.querySelector('.date')?.textContent?.trim()).toBe('2026-03-04');
    expect(el.querySelector('.number')?.textContent?.trim()).toBe('42.5');
  });

  it('re-resolves a memoized key when the catalog version moves', () => {
    const stub = createTranslationStub();
    let loaded = false;
    stub.t = (key: string) => (loaded ? `Loaded ${key}` : key);

    TestBed.configureTestingModule({
      providers: [
        { provide: TranslationService, useValue: stub },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
      ],
    });

    const fixture = TestBed.createComponent(StubHost);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.key')?.textContent?.trim()).toBe(
      'settings.title'
    );

    loaded = true;
    stub.translationsVersion.set(1);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.key')?.textContent?.trim()).toBe(
      'Loaded settings.title'
    );
  });
});
