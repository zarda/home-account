import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ApplicationRef, ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  DefaultUrlSerializer,
  Navigation,
  NavigationEnd,
  Router,
  RouterOutlet,
  provideRouter
} from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { EMPTY, filter, firstValueFrom } from 'rxjs';

import {
  ConsumedShares,
  IMPORT_FILE_MAX_BYTES,
  ShareIntakeService,
  shareRefusal
} from './share-intake.service';
import { ShareStashStore, StashedShare } from './share-stash.store';
import { AppLockService } from './app-lock.service';
import { AuthService } from './auth.service';
import { BiometricAuthService } from './biometric-auth.service';
import { NativeShareService } from './native-share.service';
import { NotificationService } from './notification.service';
import { TranslationService } from './translation.service';
import { catalogTranslator } from './testing';
import { authGuard, lockGuard, publicGuard } from '../guards';
import { SharedIntakeFile } from '../plugins/share-intake.plugin';
import { clearAttemptState, clearPinRecord, writePinRecord } from '../utils/app-lock.utils';
import { LOST_SHARE_STORAGE_KEY, clearLostShareNote, lostShareNoted } from '../utils/lost-share.utils';
import { derivePinRecord } from '../utils/pin-hash.utils';

describe('ShareIntakeService', () => {
  let service: ShareIntakeService;
  let stash: jasmine.SpyObj<ShareStashStore>;
  let nativeShare: jasmine.SpyObj<NativeShareService>;
  let router: jasmine.SpyObj<Router>;
  let currentNavigation: ReturnType<typeof signal<Navigation | null>>;
  let userId: ReturnType<typeof signal<string | null>>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let translation: jasmine.SpyObj<TranslationService>;

  function stashedRow(overrides: Partial<StashedShare> = {}): StashedShare {
    return {
      id: 's1',
      name: 'receipt.png',
      type: 'image/png',
      blob: new Blob(['x'], { type: 'image/png' }),
      receivedAt: 1,
      ...overrides
    };
  }

  beforeEach(() => {
    stash = jasmine.createSpyObj('ShareStashStore', [
      'count', 'consume', 'clearAll', 'holdClaimWindow', 'releaseClaimWindow', 'claimClock', 'takeExpired'
    ]);
    stash.takeExpired.and.returnValue(0);
    stash.claimClock.and.callFake(() => Date.now());
    stash.count.and.resolveTo(0);
    stash.consume.and.resolveTo([]);
    stash.clearAll.and.resolveTo(undefined);

    nativeShare = jasmine.createSpyObj('NativeShareService', [
      'checkPendingShares',
      'consumePendingShares',
      'completePendingShares',
      'clearPendingShares',
      'addListener'
    ]);
    nativeShare.checkPendingShares.and.resolveTo({ count: 0 });
    nativeShare.consumePendingShares.and.resolveTo({ files: [] });
    nativeShare.completePendingShares.and.resolveTo(undefined);
    nativeShare.clearPendingShares.and.resolveTo(undefined);

    currentNavigation = signal<Navigation | null>(null);
    router = jasmine.createSpyObj('Router', ['navigate', 'parseUrl'], {
      events: EMPTY,
      currentNavigation,
      url: '/dashboard'
    });
    router.parseUrl.and.callFake(url => new DefaultUrlSerializer().parse(url));
    router.navigate.and.resolveTo(true);

    userId = signal<string | null>(null);
    notifications = jasmine.createSpyObj('NotificationService', ['info', 'error']);
    translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    TestBed.configureTestingModule({
      providers: [
        ShareIntakeService,
        { provide: ShareStashStore, useValue: stash },
        { provide: NativeShareService, useValue: nativeShare },
        { provide: Router, useValue: router },
        { provide: AuthService, useValue: { userId } },
        { provide: AppLockService, useValue: { isLocked: signal(false) } },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation }
      ]
    });

    service = TestBed.inject(ShareIntakeService);
  });

  /** A consumed batch by name, each refusal as its name and its reason. */
  function named(consumed: ConsumedShares) {
    return {
      accepted: consumed.accepted.map(f => f.name),
      refused: consumed.refused.map(x => [x.file.name, x.reason])
    };
  }

  /** Flush the auth effect and the async stash checks behind it. */
  async function settle(): Promise<void> {
    TestBed.inject(ApplicationRef).tick();
    for (let i = 0; i < 4; i += 1) {
      await Promise.resolve();
    }
  }

  it('navigates to the wizard when a signed-in session finds a stash', async () => {
    stash.count.and.resolveTo(2);
    userId.set('user123');

    await settle();

    expect(router.navigate).toHaveBeenCalledWith(['/import/file'], {
      queryParams: { source: 'share' }
    });
  });

  /** A navigation still on its way to `target`, as the router's signal holds it. */
  function inFlight(target: string): Navigation {
    return { extractedUrl: new DefaultUrlSerializer().parse(target) } as Navigation;
  }

  it('carries the lost flag of a share arrival it replaces while that arrival is still on its way', async () => {
    currentNavigation.set(inFlight('/import/file?source=share&error=1'));
    stash.count.and.resolveTo(1);
    userId.set('user123');

    await settle();

    expect(router.navigate).toHaveBeenCalledOnceWith(['/import/file'], {
      queryParams: { source: 'share', error: '1' },
      replaceUrl: true
    });
  });

  it('takes the place of a standing address that says files were lost, whose own strip it can overtake', async () => {
    (Object.getOwnPropertyDescriptor(router, 'url')!.get as jasmine.Spy).and.returnValue('/import/file?source=share&error=1');
    currentNavigation.set(inFlight('/import/file'));
    stash.count.and.resolveTo(1);
    userId.set('user123');

    await settle();

    expect(router.navigate).toHaveBeenCalledOnceWith(['/import/file'], {
      queryParams: { source: 'share' },
      replaceUrl: true
    });
  });

  it('carries no lost flag when the navigation on its way is the wizard\'s own strip, or none is', async () => {
    const onItsWay: [string, Navigation | null][] = [
      ['the wizard\'s own strip', inFlight('/import/file')],
      ['a share arrival that lost nothing', inFlight('/import/file?source=share')],
      ['an address that says error=1 and is no share\'s', inFlight('/import/file?error=1')],
      ['no navigation', null]
    ];
    stash.count.and.resolveTo(1);

    for (const [name, navigation] of onItsWay) {
      router.navigate.calls.reset();
      currentNavigation.set(navigation);
      userId.set(null);
      await settle();
      userId.set('user123');
      await settle();

      expect(router.navigate)
        .withContext(name)
        .toHaveBeenCalledOnceWith(['/import/file'], { queryParams: { source: 'share' } });
    }
  });

  it('takes the wizard\'s own entry where the wizard is open, and pushes one where a Back is on its way out of it', async () => {
    (Object.getOwnPropertyDescriptor(router, 'url')!.get as jasmine.Spy).and.returnValue('/import/file#review');
    stash.count.and.resolveTo(1);
    userId.set('user123');
    await settle();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/import/file'], {
      queryParams: { source: 'share' },
      replaceUrl: true
    });

    router.navigate.calls.reset();
    currentNavigation.set({ ...inFlight('/dashboard'), trigger: 'popstate' });
    await service.openIfPending();

    expect(router.navigate).toHaveBeenCalledOnceWith(['/import/file'], { queryParams: { source: 'share' } });
  });

  it('does nothing while signed out', async () => {
    stash.count.and.resolveTo(2);

    await settle();

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('stays put when the stash is empty', async () => {
    userId.set('user123');

    await settle();

    expect(router.navigate).not.toHaveBeenCalled();
  });

  describe('a share past its window, with nothing left to open the wizard on', () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`is said once, naming no file, in ${locale}`, async () => {
        const t = catalogTranslator(locale, { strict: true });
        translation.t.and.callFake(catalogTranslator(locale));
        stash.takeExpired.and.returnValues(1, 0);
        userId.set('user123');

        await settle();
        await service.openIfPending();

        expect(router.navigate).not.toHaveBeenCalled();
        expect(notifications.info).toHaveBeenCalledOnceWith(t('import.shareExpired', { count: 1 }), { durationMs: 5000 });
      });
    }

    for (const [locale, three] of [
      ['en', "3 shared files waited too long and weren't taken. Share them again to import them."],
      ['ja', '共有されたファイル3件は時間が経ちすぎたため、取り込まれませんでした。もう一度共有してインポートしてください。'],
      ['tc', '有 3 個分享的檔案等候過久，未能接收。請再分享一次以匯入。']
    ] as const) {
      it(`says how many, where there are three, in ${locale}`, async () => {
        translation.t.and.callFake(catalogTranslator(locale));
        stash.takeExpired.and.returnValues(3, 0);
        userId.set('user123');

        await settle();

        expect(notifications.info).toHaveBeenCalledOnceWith(three, { durationMs: 5000 });
      });
    }

    it('is left for the wizard to say where another share opens it', async () => {
      stash.count.and.resolveTo(1);
      stash.takeExpired.and.returnValues(1, 0);
      userId.set('user123');

      await settle();

      expect(notifications.info).not.toHaveBeenCalled();
      expect((await service.consumeAll()).expired).toBe(1);
    });

    it('is left for the review that asked, where a hold finds only expired ones', async () => {
      stash.takeExpired.and.returnValues(1, 0);
      userId.set('user123');

      expect(await service.holdPending()).toBe(0);

      expect(notifications.info).not.toHaveBeenCalled();
      expect(service.takeExpired()).toBe(1);
      expect(service.takeExpired()).toBe(0);
    });

    it('is left for a drain that is still reading, whose own notice it would otherwise replace', async () => {
      let read: (rows: StashedShare[]) => void = () => undefined;
      stash.consume.and.returnValue(new Promise<StashedShare[]>(resolve => { read = resolve; }));
      stash.takeExpired.and.returnValues(1, 0);
      userId.set('user123');
      const drain = service.consumeAll();

      await service.openIfPending();
      expect(notifications.info).not.toHaveBeenCalled();

      read([]);
      expect((await drain).expired).toBe(1);
    });
  });

  describe('what is still to be said of a share, as the account changes', () => {
    beforeEach(() => sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY));
    afterEach(() => sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY));

    for (const { change, next } of [{ change: 'a sign-out', next: null }, { change: 'another account', next: 'user456' }]) {
      it(`is dropped at ${change}`, async () => {
        userId.set('user123');
        await settle();
        sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, '1');
        let expired = 1;
        stash.takeExpired.and.callFake(() => {
          const taken = expired;
          expired = 0;
          return taken;
        });

        userId.set(next);
        await settle();

        expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(service.takeExpired()).toBe(0);
      });
    }

    for (const { note, owner } of [{ note: 'user123', owner: 'its own' }, { note: '', owner: 'nobody\'s' }]) {
      it(`outlives a session that starts, which is how a reload or a sign-in looks, where the note is ${owner}`, async () => {
        sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, note);

        userId.set('user123');
        await settle();

        expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBe(note);
      });
    }

    it('is dropped as a session starts on another account\'s note, which is how a page reloaded for a switch in another tab looks', async () => {
      sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, 'user123');

      userId.set('user456');
      await settle();

      expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();
    });

    it('is left to the next page by a wizard that closed before saying it, and to nobody once the session has ended', async () => {
      service.sayLostShareLater();
      expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();

      userId.set('user123');
      service.sayLostShareLater();
      expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBe('user123');
    });

    it('takes back an expired share a closed wizard had no page to say on, and none once the session has ended', async () => {
      service.sayExpiredLater(1);
      expect(service.takeExpired()).toBe(0);

      userId.set('user123');
      service.sayExpiredLater(2);
      expect(notifications.info).not.toHaveBeenCalled();
      expect(service.takeExpired()).toBe(2);
    });
  });

  describe('openIfPending', () => {
    it('opens the wizard on a share that waits', async () => {
      userId.set('user123');
      await settle();
      stash.releaseClaimWindow.calls.reset();
      stash.count.and.resolveTo(1);

      await service.openIfPending();

      expect(router.navigate).toHaveBeenCalledOnceWith(['/import/file'], { queryParams: { source: 'share' } });
      expect(stash.releaseClaimWindow).withContext('the window stays held until the share is taken').not.toHaveBeenCalled();
    });

    it('goes nowhere when nothing waits, and lets the window run again', async () => {
      userId.set('user123');
      await settle();
      stash.releaseClaimWindow.calls.reset();

      await service.openIfPending();

      expect(router.navigate).not.toHaveBeenCalled();
      expect(stash.releaseClaimWindow).toHaveBeenCalledTimes(1);
    });

    it('goes nowhere for a session that has signed out', async () => {
      stash.count.and.resolveTo(1);

      await service.openIfPending();

      expect(stash.count).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('holdPending', () => {
    it('stops the claim window before it counts, and says how many shares wait', async () => {
      stash.count.and.resolveTo(2);

      expect(await service.holdPending()).toBe(2);
      expect(stash.holdClaimWindow).toHaveBeenCalledBefore(stash.count);
      expect(stash.releaseClaimWindow).not.toHaveBeenCalled();
    });

    it('holds no window when nothing waits', async () => {
      expect(await service.holdPending()).toBe(0);
      expect(stash.releaseClaimWindow).toHaveBeenCalledTimes(1);
    });
  });

  it('lets the claim window run again once the shares are taken, and keeps it held when the stash cannot be read', async () => {
    stash.consume.and.rejectWith(new Error('stash unavailable'));
    await expectAsync(service.consumeAll()).toBeRejected();
    expect(stash.releaseClaimWindow).withContext('after a failed read').not.toHaveBeenCalled();

    stash.consume.and.resolveTo([]);
    await service.consumeAll();
    expect(stash.releaseClaimWindow).withContext('after a drain').toHaveBeenCalledTimes(1);
  });

  it('consumes the visible stash rows into files', async () => {
    stash.consume.and.resolveTo([
      stashedRow(),
      stashedRow({ id: 's2', name: 'doc.pdf', type: 'application/pdf' })
    ]);

    const { accepted, refused } = await service.consumeAll();

    expect(accepted.map(f => f.name)).toEqual(['receipt.png', 'doc.pdf']);
    expect(accepted[0].type).toBe('image/png');
    expect(refused).toEqual([]);
    expect(stash.consume).toHaveBeenCalled();
  });

  it('hands back oversized, unsupported, backup and empty files as refused, each with its reason', async () => {
    const oversized = stashedRow({
      id: 'big',
      name: 'huge.png',
      blob: new Blob([new Uint8Array(IMPORT_FILE_MAX_BYTES + 1)], { type: 'image/png' })
    });
    const executable = stashedRow({
      id: 'exe',
      name: 'run.exe',
      type: 'application/octet-stream',
      blob: new Blob(['MZ'], { type: 'application/octet-stream' })
    });
    const empty = stashedRow({
      id: 'blank',
      name: 'blank.png',
      blob: new Blob([], { type: 'image/png' })
    });
    const backup = stashedRow({
      id: 'json',
      name: 'backup.json',
      type: 'application/json',
      blob: new Blob(['{}'], { type: 'application/json' })
    });
    stash.consume.and.resolveTo([stashedRow(), oversized, executable, empty, backup]);

    expect(named(await service.consumeAll())).toEqual({
      accepted: ['receipt.png'],
      refused: [
        ['huge.png', 'tooLarge'],
        ['run.exe', 'type'],
        ['blank.png', 'empty'],
        ['backup.json', 'backup']
      ]
    });
  });

  it('accepts a csv by extension when the mime type is blank', () => {
    expect(shareRefusal(new File(['a,b'], 'statement.csv', { type: '' }))).toBeNull();
  });

  it('rejects an unknown type with an unknown extension', () => {
    expect(shareRefusal(new File(['x'], 'movie.mkv', { type: 'video/x-matroska' }))).toBe('type');
  });

  it('refuses a binary spreadsheet typed application/vnd.ms-excel for its type, with or without an .xls extension', () => {
    const compoundFile = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const typed = { type: 'application/vnd.ms-excel' };

    expect(shareRefusal(new File([compoundFile], 'statement.xls', typed))).toBe('type');
    expect(shareRefusal(new File([compoundFile], 'statement', typed))).toBe('type');
    expect(shareRefusal(new File(['a,b'], 'statement.csv', typed)))
      .withContext('the extension, never the type, is what lets a CSV so typed through')
      .toBeNull();
  });

  it('refuses a file for the reason the dropzone would give before calling it empty', () => {
    expect(shareRefusal(new File([], 'blank.exe', { type: '' }))).toBe('type');
    const huge = new File([new Uint8Array(IMPORT_FILE_MAX_BYTES + 1)], 'huge.exe', { type: '' });
    expect(shareRefusal(huge)).toBe('tooLarge');
    const hugeBackup = new File([new Uint8Array(IMPORT_FILE_MAX_BYTES + 1)], 'huge.json', {
      type: 'application/json'
    });
    expect(shareRefusal(hugeBackup)).toBe('tooLarge');
  });

  it('calls a JSON backup a backup, by its type or by its extension', () => {
    expect(shareRefusal(new File(['{}'], 'backup.json', { type: '' }))).toBe('backup');
    expect(shareRefusal(new File(['{}'], 'export', { type: 'application/json' }))).toBe('backup');
    expect(shareRefusal(new File([], 'empty.json', { type: 'application/json' }))).toBe('backup');
  });

  describe('consumeNative', () => {
    function sidecarFile(overrides: Partial<SharedIntakeFile> = {}): SharedIntakeFile {
      return {
        id: 'e1',
        name: 'receipt.jpg',
        mimeType: 'image/jpeg',
        receivedAt: String(Date.now()),
        base64: btoa('hi'),
        ...overrides
      };
    }

    beforeEach(() => {
      spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
    });

    it('builds a File carrying the mime type the sidecar recorded', async () => {
      nativeShare.consumePendingShares.and.resolveTo({ files: [sidecarFile()] });

      const files = (await service.consumeAll()).accepted;

      expect(files.length).toBe(1);
      expect(files[0].name).toBe('receipt.jpg');
      expect(files[0].type).toBe('image/jpeg');
    });

    it('claims only shares inside the freshness window', async () => {
      const stale = sidecarFile({
        id: 'stale',
        name: 'old.jpg',
        receivedAt: String(Date.now() - 31 * 60 * 1000)
      });
      nativeShare.consumePendingShares.and.resolveTo({ files: [sidecarFile(), stale] });

      const files = (await service.consumeAll()).accepted;

      expect(files.map(f => f.name)).toEqual(['receipt.jpg']);
    });

    it('completes every fetched share, claimed and expired alike', async () => {
      const stale = sidecarFile({
        id: 'stale',
        receivedAt: String(Date.now() - 31 * 60 * 1000)
      });
      nativeShare.consumePendingShares.and.resolveTo({ files: [sidecarFile(), stale] });

      await service.consumeAll();

      expect(nativeShare.completePendingShares).toHaveBeenCalledWith({ ids: ['e1', 'stale'] });
    });

    it('treats a share with no receivedAt as expired', async () => {
      nativeShare.consumePendingShares.and.resolveTo({
        files: [sidecarFile({ receivedAt: '' })]
      });

      expect(await service.consumeAll())
        .withContext('a sidecar written before receivedAt existed is expired, as the web stash drops its rows from before owners were recorded')
        .toEqual({ accepted: [], refused: [], expired: 1 });
      expect(nativeShare.completePendingShares).toHaveBeenCalledWith({ ids: ['e1'] });
    });

    it('hands back a raw HEIC as refused for its type, and completes it', async () => {
      nativeShare.consumePendingShares.and.resolveTo({
        files: [sidecarFile({ id: 'h1', name: 'IMG_0001.HEIC', mimeType: 'image/heic' })]
      });

      expect(named(await service.consumeAll())).toEqual({
        accepted: [],
        refused: [['IMG_0001.HEIC', 'type']]
      });
      expect(nativeShare.completePendingShares).toHaveBeenCalledWith({ ids: ['h1'] });
    });

    it('names no share past the claim window among the refused', async () => {
      nativeShare.consumePendingShares.and.resolveTo({
        files: [sidecarFile({
          id: 'old',
          name: 'old.heic',
          mimeType: 'image/heic',
          receivedAt: String(Date.now() - 31 * 60 * 1000)
        })]
      });

      expect(await service.consumeAll()).toEqual({ accepted: [], refused: [], expired: 1 });
    });

    /** A container that holds `files` until they are completed. */
    function containerOf(...files: SharedIntakeFile[]): void {
      let held = files;
      nativeShare.checkPendingShares.and.callFake(async () => ({ count: held.length }));
      nativeShare.consumePendingShares.and.callFake(async () => ({ files: held }));
      nativeShare.completePendingShares.and.callFake(async ({ ids }) => {
        held = held.filter(file => !ids.includes(file.id));
      });
    }

    const stale = (id: string) => sidecarFile({ id, receivedAt: String(Date.now() - 31 * 60 * 1000) });

    it('says how many it completed as expired, and none at the next drain', async () => {
      containerOf(sidecarFile(), stale('old-1'), stale('old-2'));

      const first = await service.consumeAll();

      expect(first.accepted.length).toBe(1);
      expect(first.expired).toBe(2);
      expect((await service.consumeAll()).expired).toBe(0);
    });

    it('counts an expired share once when two drains read it before either completes it', async () => {
      nativeShare.consumePendingShares.and.resolveTo({ files: [stale('old')] });

      const drains = await Promise.all([service.consumeAll(), service.consumeAll()]);

      expect(drains.map(drain => drain.expired).sort()).toEqual([0, 1]);
    });

    it('opens no wizard on a container of expired shares: they are completed and said once', async () => {
      containerOf(stale('old-1'), stale('old-2'));
      userId.set('user123');

      await service.openIfPending();
      await service.openIfPending();

      expect(router.navigate).not.toHaveBeenCalled();
      expect(nativeShare.completePendingShares).toHaveBeenCalledOnceWith({ ids: ['old-1', 'old-2'] });
      expect(notifications.info.calls.allArgs().map(([message]) => message)).toEqual(['import.shareExpired']);
    });

    it('leaves a container of expired shares alone while signed out, and says them once after the sign-in', async () => {
      containerOf(stale('old'));
      let activated: () => void = () => undefined;
      nativeShare.addListener.and.callFake(async (_event, listener) => {
        activated = listener as () => void;
        return { remove: async () => undefined };
      });
      await service.init();

      activated();
      await settle();
      await settle();
      expect(nativeShare.consumePendingShares).not.toHaveBeenCalled();
      expect(nativeShare.completePendingShares).not.toHaveBeenCalled();

      userId.set('user123');
      await settle();
      await settle();
      expect(nativeShare.completePendingShares).toHaveBeenCalledOnceWith({ ids: ['old'] });
      expect(notifications.info.calls.allArgs().map(([message]) => message)).toEqual(['import.shareExpired']);
    });

    it('opens the wizard where a claimable share waits beside an expired one, and leaves the expired one to its drain to say', async () => {
      containerOf(sidecarFile(), stale('old'));
      userId.set('user123');

      await service.openIfPending();

      expect(router.navigate).toHaveBeenCalledOnceWith(['/import/file'], { queryParams: { source: 'share' } });
      expect(nativeShare.completePendingShares).withContext('the claimable one is not touched').toHaveBeenCalledOnceWith({ ids: ['old'] });
      expect(notifications.info).not.toHaveBeenCalled();
      const drained = await service.consumeAll();
      expect(drained.accepted.length).toBe(1);
      expect(drained.expired).toBe(1);
    });

    it('still opens the wizard on a container it can count and not read, for the wizard to say so', async () => {
      nativeShare.checkPendingShares.and.resolveTo({ count: 1 });
      nativeShare.consumePendingShares.and.rejectWith(new Error('container unavailable'));
      userId.set('user123');

      await service.openIfPending();

      expect(router.navigate).toHaveBeenCalledTimes(1);
    });

    it('does not count a share a review held as expired', async () => {
      stash.claimClock.and.returnValue(Date.now() - 60 * 60 * 1000);
      containerOf(sidecarFile({ receivedAt: String(Date.now() - 80 * 60 * 1000) }));

      const drained = await service.consumeAll();

      expect(drained.accepted.length).toBe(1);
      expect(drained.expired).toBe(0);
    });

    it('claims a share that was inside the window when a review stopped it, and none that was already past it', async () => {
      const heldAt = Date.now() - 2 * 60 * 60 * 1000;
      stash.claimClock.and.returnValue(heldAt);
      nativeShare.consumePendingShares.and.resolveTo({
        files: [
          sidecarFile({ id: 'in', name: 'in.jpg', receivedAt: String(heldAt - 29 * 60 * 1000) }),
          sidecarFile({ id: 'out', name: 'out.jpg', receivedAt: String(heldAt - 31 * 60 * 1000) }),
          sidecarFile({ id: 'later', name: 'later.jpg', receivedAt: String(heldAt + 60 * 1000) })
        ]
      });

      expect(named(await service.consumeAll()).accepted).toEqual(['in.jpg', 'later.jpg']);
      expect(nativeShare.completePendingShares).toHaveBeenCalledOnceWith({ ids: ['in', 'out', 'later'] });
      expect(stash.releaseClaimWindow).toHaveBeenCalledTimes(1);
    });

    it('counts only the shares inside the window as waiting, takes none of them, and lets the expired one go for the caller to say with them', async () => {
      containerOf(sidecarFile(), stale('stale'));

      expect(await service.holdPending()).toBe(1);

      expect(stash.holdClaimWindow).toHaveBeenCalledTimes(1);
      expect(nativeShare.completePendingShares).toHaveBeenCalledOnceWith({ ids: ['stale'] });
      expect(service.takeExpired()).toBe(1);
      const drained = await service.consumeAll();
      expect(drained.accepted.length).toBe(1);
      expect(drained.expired).withContext('said already').toBe(0);
    });

    it('still says how many shares wait where the expired one beside them cannot be completed, and leaves that one to the drain', async () => {
      containerOf(sidecarFile(), stale('stale'));
      nativeShare.completePendingShares.and.rejectWith(new Error('container unavailable'));

      expect(await service.holdPending()).toBe(1);
      expect(service.takeExpired()).toBe(0);

      containerOf(sidecarFile(), stale('stale'));
      expect((await service.consumeAll()).expired).toBe(1);
    });

    it('says nothing waits where every native share is past the window', async () => {
      nativeShare.checkPendingShares.and.resolveTo({ count: 1 });
      nativeShare.consumePendingShares.and.resolveTo({
        files: [sidecarFile({ receivedAt: String(Date.now() - 31 * 60 * 1000) })]
      });

      expect(await service.holdPending()).toBe(0);
      expect(nativeShare.completePendingShares).toHaveBeenCalledOnceWith({ ids: ['e1'] });
      expect(service.takeExpired()).withContext('for the review to say').toBe(1);
    });

    describe('while a review holds a share', () => {
      let held: number | null;

      beforeEach(() => {
        held = null;
        let now = Date.now();
        stash.claimClock.and.callFake(() => held ?? (now += 1));
        stash.holdClaimWindow.and.callFake(() => { held ??= now; });
        stash.releaseClaimWindow.and.callFake(() => { held = null; });
        userId.set('user123');
      });

      /** One activation of the app: the count that opens the wizard, then the wizard's own. */
      async function activate(): Promise<number> {
        await service.openIfPending();
        return service.holdPending();
      }

      it('reads no file at a second activation, by either count', async () => {
        containerOf(sidecarFile(), stale('old'));
        expect(await activate()).toBe(1);
        nativeShare.consumePendingShares.calls.reset();
        router.navigate.calls.reset();

        expect(await activate()).toBe(1);

        expect(nativeShare.consumePendingShares).not.toHaveBeenCalled();
        expect(router.navigate).withContext('the wizard is still sent the share').toHaveBeenCalledTimes(1);
      });

      it('reads the files again for a further share', async () => {
        containerOf(sidecarFile());
        await activate();
        nativeShare.consumePendingShares.calls.reset();
        containerOf(sidecarFile(), sidecarFile({ id: 'e2' }));

        expect(await activate()).toBe(2);

        expect(nativeShare.consumePendingShares).toHaveBeenCalledTimes(1);
      });

      it('reads the files again for a further share that brings the count back to what it was before the last read swept a broken entry', async () => {
        nativeShare.checkPendingShares.and.resolveTo({ count: 2 });
        nativeShare.consumePendingShares.and.resolveTo({ files: [sidecarFile()] });
        expect(await service.holdPending()).toBe(1);
        nativeShare.consumePendingShares.calls.reset();
        containerOf(sidecarFile(), sidecarFile({ id: 'e2' }));

        expect(await service.holdPending()).toBe(2);

        expect(nativeShare.consumePendingShares).toHaveBeenCalledTimes(1);
      });

      it('reads the files again once the held ones were taken, or cleared', async () => {
        for (const empty of [() => service.consumeAll(), () => service.clearAll()]) {
          containerOf(sidecarFile());
          held = Date.now();
          await activate();
          const clock = held;
          await empty();
          held = clock;
          containerOf(stale('old'));

          expect(await service.holdPending()).toBe(0);
        }
      });
    });

    describe('for a session that ends while the container is being read', () => {
      /** Holds one answer of the container back until the case gives it. */
      function heldBack<T>(spy: jasmine.Spy<() => Promise<T>>, answer: T): () => void {
        let give: () => void = () => undefined;
        spy.and.returnValue(new Promise<T>(resolve => { give = () => resolve(answer); }));
        return give;
      }

      const reads: [string, () => Promise<unknown>, unknown][] = [
        ['a drain', () => service.consumeAll(), { accepted: [], refused: [], expired: 0 }],
        ['a hold', () => service.holdPending(), 0]
      ];

      beforeEach(() => userId.set('user123'));

      for (const next of [null, 'user456']) {
        for (const [index, name] of ['a drain', 'a hold'].entries()) {
          it(`leaves the files of ${name} where they are, and tells ${next ?? 'nobody'} of none`, async () => {
            nativeShare.checkPendingShares.and.resolveTo({ count: 2 });
            const give = heldBack(nativeShare.consumePendingShares, { files: [sidecarFile(), stale('old')] });
            const read = reads[index][1]();
            await settle();
            nativeShare.checkPendingShares.and.resolveTo({ count: 0 });
            userId.set(next);
            await settle();
            give();

            expect(await read).toEqual(reads[index][2]);

            expect(nativeShare.completePendingShares).not.toHaveBeenCalled();
            expect(service.takeExpired()).toBe(0);
          });
        }
      }

      it('completes no expired share counted before the sign-out and read after it', async () => {
        const give = heldBack(nativeShare.checkPendingShares, { count: 1 });
        nativeShare.consumePendingShares.and.resolveTo({ files: [stale('old')] });
        const hold = service.holdPending();
        userId.set(null);
        give();

        expect(await hold).toBe(0);

        expect(nativeShare.consumePendingShares).not.toHaveBeenCalled();
        expect(nativeShare.completePendingShares).not.toHaveBeenCalled();
      });

      for (const [index, name] of ['a drain', 'a hold'].entries()) {
        it(`tells the next account nothing of an expired share whose completion by ${name} was under way`, async () => {
          containerOf(stale('old'));
          const give = heldBack<void>(nativeShare.completePendingShares as jasmine.Spy<() => Promise<void>>, undefined);
          const read = reads[index][1]();
          await settle();
          await settle();
          expect(nativeShare.completePendingShares).withContext('precondition: under way').toHaveBeenCalled();
          userId.set('user456');
          await settle();
          give();

          expect(await read).toEqual(reads[index][2]);
          expect(service.takeExpired()).toBe(0);
        });
      }

      it('calls nothing lost where the container could not be read', async () => {
        let refuse: () => void = () => undefined;
        nativeShare.consumePendingShares.and.returnValue(new Promise((_resolve, reject) => {
          refuse = () => reject(new Error('container unavailable'));
        }));
        const drain = service.consumeAll();
        userId.set('user456');
        refuse();

        expect(await drain).toEqual({ accepted: [], refused: [], expired: 0 });
      });

      it('opens no wizard on what it counted', async () => {
        nativeShare.checkPendingShares.and.resolveTo({ count: 1 });
        const give = heldBack(nativeShare.consumePendingShares, { files: [sidecarFile()] });
        const opened = service.openIfPending();
        await settle();
        userId.set(null);
        give();
        await opened;

        expect(router.navigate).not.toHaveBeenCalled();
      });
    });

    it('reads no file off the device when the container is empty', async () => {
      expect(await service.holdPending()).toBe(0);
      expect(nativeShare.consumePendingShares).not.toHaveBeenCalled();
    });

    it('clears the native container on native, and the note of a lost share', async () => {
      sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, '1');

      await service.clearAll();

      expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();

      expect(nativeShare.clearPendingShares).toHaveBeenCalled();
      expect(stash.clearAll).not.toHaveBeenCalled();
    });
  });

  it('clears the web stash on web, and the note of a lost share', async () => {
    sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, '1');

    await service.clearAll();

    expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();

    expect(stash.clearAll).toHaveBeenCalled();
  });
});

@Component({
  selector: 'app-share-arrival-stub',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubPage {}

describe('ShareIntakeService over a real router', () => {
  let stash: jasmine.SpyObj<ShareStashStore>;
  let userId: ReturnType<typeof signal<string | null>>;
  let reachedGuard: Promise<void>;
  let openGuard: () => void;

  beforeEach(() => {
    stash = jasmine.createSpyObj('ShareStashStore', ['count', 'consume', 'clearAll', 'releaseClaimWindow', 'takeExpired']);
    stash.takeExpired.and.returnValue(0);
    stash.count.and.resolveTo(0);
    userId = signal<string | null>(null);

    let reached: () => void = () => undefined;
    reachedGuard = new Promise<void>(resolve => (reached = resolve));
    const held = new Promise<boolean>(resolve => (openGuard = () => resolve(true)));
    const heldOpen = () => {
      reached();
      return held;
    };

    TestBed.configureTestingModule({
      providers: [
        ShareIntakeService,
        provideRouter([{ path: 'import/file', component: StubPage, canActivate: [heldOpen] }]),
        { provide: ShareStashStore, useValue: stash },
        {
          provide: NativeShareService,
          useValue: jasmine.createSpyObj('NativeShareService', ['addListener'])
        },
        { provide: AuthService, useValue: { userId } },
        { provide: AppLockService, useValue: { isLocked: signal(false) } },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['info', 'error']) },
        { provide: TranslationService, useValue: { t: (key: string) => key } }
      ]
    });
    TestBed.inject(ShareIntakeService);
  });

  it('leaves the wizard\'s address with error=1 when the stash\'s count answers while the worker\'s redirect is still held at its guard', async () => {
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.callThrough();
    const settled = firstValueFrom(router.events.pipe(filter(event => event instanceof NavigationEnd)));

    const arrival = router.navigateByUrl('/import/file?source=share&error=1');
    await reachedGuard;
    expect(router.url).withContext('the arrival is held, not landed').toBe('/');

    stash.count.and.resolveTo(1);
    userId.set('user123');
    TestBed.inject(ApplicationRef).tick();
    for (let i = 0; i < 4; i += 1) {
      await Promise.resolve();
    }
    expect(navigate).withContext('the sign-in navigation').toHaveBeenCalledTimes(1);
    expect(await arrival).withContext('the arrival was replaced before it landed').toBeFalse();

    openGuard();
    await settled;

    expect(router.url).toBe('/import/file?source=share&error=1');
  });
});

/** The wizard as far as a lost share goes: it says the sentence for its flags or for the note, and takes the flags off the address. */
@Component({
  selector: 'app-share-wizard-stub',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubWizard implements OnInit {
  private router = inject(Router);
  private notifications = inject(NotificationService);

  ngOnInit(): void {
    if (this.router.url.includes('error=1') || lostShareNoted()) this.notifications.error('import.shareLost');
    clearLostShareNote();
    if (!this.router.url.includes('source=share')) return;
    void this.router.navigate(['/import/file'], { replaceUrl: true });
  }
}

@Component({
  selector: 'app-share-shell-stub',
  standalone: true,
  imports: [RouterOutlet],
  template: '<router-outlet />',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubShell {}

describe('ShareIntakeService after a lost share was turned away, over the real guards, lock and router', () => {
  const LOST = '/import/file?source=share&error=1';
  const UID = 'lost-share-user';
  const PIN = '1234';

  interface Reader { id: string; preferences: { enableAppLock: boolean } }

  let stash: jasmine.SpyObj<ShareStashStore>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let user: ReturnType<typeof signal<Reader | null>>;
  let isLoading: ReturnType<typeof signal<boolean>>;
  let root: ComponentFixture<StubShell>;
  let router: Router;
  let location: Location;
  let lockScreen: Promise<void>;
  let pin: Awaited<ReturnType<typeof derivePinRecord>>;

  beforeAll(async () => {
    pin = await derivePinRecord(PIN, 1000);
  });

  beforeEach(() => {
    sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
    writePinRecord(UID, pin);
    stash = jasmine.createSpyObj('ShareStashStore', ['count', 'consume', 'clearAll', 'releaseClaimWindow', 'takeExpired']);
    stash.count.and.resolveTo(0);
    stash.takeExpired.and.returnValue(0);
    notifications = jasmine.createSpyObj('NotificationService', ['info', 'error']);
    user = signal<Reader | null>(null);
    isLoading = signal(false);
    lockScreen = Promise.resolve();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: StubPage, canActivate: [publicGuard] },
          { path: 'lock', loadComponent: () => lockScreen.then(() => StubPage), canActivate: [lockGuard] },
          {
            path: '',
            component: StubShell,
            canActivate: [authGuard],
            canActivateChild: [authGuard],
            children: [
              { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
              { path: 'dashboard', component: StubPage },
              { path: 'budgets', component: StubPage },
              { path: 'import/file', component: StubWizard }
            ]
          }
        ]),
        { provide: ShareStashStore, useValue: stash },
        { provide: NativeShareService, useValue: jasmine.createSpyObj('NativeShareService', ['addListener']) },
        {
          provide: AuthService,
          useValue: {
            currentUser: user,
            userId: computed(() => user()?.id ?? null),
            isAuthenticated: () => !!user(),
            isLoading,
            profileDegraded: signal(false)
          }
        },
        { provide: BiometricAuthService, useValue: { available: signal(false) } },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: { t: (key: string) => key } }
      ]
    });
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    root = TestBed.createComponent(StubShell);
    TestBed.inject(ShareIntakeService);
  });

  afterEach(() => {
    sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
    clearPinRecord(UID);
    clearAttemptState(UID);
  });

  const said = () => notifications.error.calls.allArgs().map(([message]) => message);

  /** Renders until every navigation, and the guards' own wait on a loading session, has had time to end. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 12; i += 1) {
      TestBed.tick();
      root.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }

  /** A load of the page at `url`, its history holding that one entry. */
  async function load(url: string): Promise<void> {
    location.replaceState(url);
    router.initialNavigation();
    await settle();
  }

  const signIn = (enableAppLock: boolean) => user.set({ id: UID, preferences: { enableAppLock } });

  /** What the lock screen does with a right PIN. */
  async function unlock(): Promise<void> {
    const lock = TestBed.inject(AppLockService);
    expect(await lock.unlockWithPin(PIN)).withContext('unlocked').toBeTrue();
    await router.navigateByUrl(lock.consumeRedirect());
    await settle();
  }

  /**
   * Goes Back an entry at a time, then to the first entry outright, which a
   * page that sends the reader on would keep a single step from reaching, and
   * reads each address on the way.
   */
  async function backToTheStart(): Promise<string[]> {
    const met: string[] = [];
    const popped = location.subscribe(event => met.push(event.url ?? ''));
    for (let i = 0; i < 6; i += 1) {
      location.back();
      await settle();
    }
    for (let steps = 12; steps > 0 && met.length < 100; steps -= 1) {
      const before = met.length;
      location.historyGo(-steps);
      if (met.length > before) break;
    }
    await settle();
    popped.unsubscribe();
    return met;
  }

  async function expectSaidOnceAndNoMore(): Promise<void> {
    expect(said()).toEqual(['import.shareLost']);
    expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).withContext('the note, for a reload').toBeNull();
    await router.navigateByUrl('/budgets');
    const met = await backToTheStart();
    expect(met.length).withContext('entries Back went to').toBeGreaterThan(0);
    expect(met.filter(url => url.includes('error=1'))).withContext('addresses Back found').toEqual([]);
    expect(said()).withContext('after Back').toEqual(['import.shareLost']);
  }

  it('says a share lost signed out once, on the first page after the sign-in', async () => {
    await load(LOST);
    expect(router.url).toBe('/login');
    expect(said()).withContext('on the sign-in page').toEqual([]);

    signIn(false);
    TestBed.tick();
    await router.navigateByUrl('/dashboard');
    await settle();

    expect(router.url).toBe('/dashboard');
    await expectSaidOnceAndNoMore();
  });

  it('says it after the unlock where the sign-in is followed by the lock', async () => {
    await load(LOST);
    signIn(true);
    await router.navigateByUrl('/dashboard');
    await settle();
    expect(router.url).toBe('/lock');
    expect(said()).withContext('on the lock screen').toEqual([]);

    await unlock();

    expect(router.url).toBe('/dashboard');
    await expectSaidOnceAndNoMore();
  });

  it('leaves it to the wizard behind the lock where nothing else waits, since the remembered address says it', async () => {
    signIn(true);
    await load(LOST);
    expect(router.url).toBe('/lock');

    await unlock();

    expect(router.url).toBe('/import/file');
    await expectSaidOnceAndNoMore();
  });

  it('says it once behind the lock beside an earlier share whose count answers after the redirect', async () => {
    let answer: (count: number) => void = () => undefined;
    stash.count.and.returnValue(new Promise<number>(resolve => { answer = resolve; }));
    signIn(true);
    await load(LOST);
    expect(router.url).toBe('/lock');
    answer(1);
    await settle();
    expect(router.url).toBe('/lock');

    await unlock();

    expect(router.url).withContext('the wizard, where the earlier share is listed').toBe('/import/file');
    await expectSaidOnceAndNoMore();
  });

  it('says it once where the count answers while the lock screen is still being fetched', async () => {
    let fetched: () => void = () => undefined;
    lockScreen = new Promise<void>(resolve => { fetched = resolve; });
    stash.count.and.resolveTo(1);
    signIn(true);
    await load(LOST);
    fetched();
    await settle();
    expect(router.url).toBe('/lock');

    await unlock();

    expect(router.url).toBe('/import/file');
    await expectSaidOnceAndNoMore();
  });

  it('says it once behind the lock beside an earlier share whose count answers before the redirect', async () => {
    isLoading.set(true);
    stash.count.and.resolveTo(1);
    signIn(false);
    await load(LOST);
    expect(stash.count).withContext('the count, answered with the arrival still held').toHaveBeenCalled();
    expect(router.url).toBe('/');
    signIn(true);
    isLoading.set(false);
    await settle();
    expect(router.url).toBe('/lock');

    await unlock();

    expect(router.url).toBe('/import/file');
    await expectSaidOnceAndNoMore();
  });

  it('says it once where an earlier share opens the wizard in place of the arrival, signed in and unlocked', async () => {
    isLoading.set(true);
    stash.count.and.resolveTo(1);
    signIn(false);
    await load(LOST);
    expect(router.url).withContext('the arrival, still held').toBe('/');

    isLoading.set(false);
    await settle();

    expect(router.url).toBe('/import/file');
    await expectSaidOnceAndNoMore();
  });

  it('says it once where an earlier share is counted as the wizard takes the flags off the address', async () => {
    let answer: (count: number) => void = () => undefined;
    stash.count.and.returnValue(new Promise<number>(resolve => { answer = resolve; }));
    signIn(false);
    notifications.error.and.callFake(() => answer(1));
    await load(LOST);

    expect(router.url).withContext('sent there again, for the earlier share').toBe('/import/file?source=share');
    await expectSaidOnceAndNoMore();
  });

  it('says nothing to a second account that signs in after the one whose share was lost', async () => {
    stash.takeExpired.and.returnValues(1, 0);
    signIn(true);
    await load(LOST);
    expect(router.url).toBe('/lock');

    user.set(null);
    await router.navigateByUrl('/login');
    await settle();
    user.set({ id: 'second-reader', preferences: { enableAppLock: false } });
    TestBed.tick();
    await router.navigateByUrl('/dashboard');
    await settle();

    expect(router.url).toBe('/dashboard');
    expect(said()).toEqual([]);
    expect(notifications.info).not.toHaveBeenCalled();
  });

  for (const { note, reader, sentences } of [
    { note: 'first-reader', reader: 'another account', sentences: [] },
    { note: UID, reader: 'the account it was noted for', sentences: ['import.shareLost'] }
  ]) {
    it(`says a note that outlived a reload to ${sentences.length ? '' : 'nobody but its own reader, not to '}${reader}`, async () => {
      sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, note);
      await load('/login');

      signIn(false);
      await router.navigateByUrl('/dashboard');
      await settle();

      expect(router.url).toBe('/dashboard');
      expect(said()).toEqual(sentences);
      expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();
    });
  }

  /** A share that arrives on the page shown, and the wizard's own strip of its flag. */
  async function shareArrives(): Promise<void> {
    await TestBed.inject(ShareIntakeService).openIfPending();
    await router.navigate(['/import/file'], { replaceUrl: true });
    await settle();
  }

  it('takes one entry of the history for the wizard however many shares arrive on it, so one Back leaves it', async () => {
    signIn(false);
    await load('/dashboard');
    stash.count.and.resolveTo(1);

    await shareArrives();
    await shareArrives();
    await shareArrives();
    expect(router.url).toBe('/import/file');

    location.back();
    await settle();

    expect(router.url).toBe('/dashboard');
  });

  it('leaves the page an ordinary relock covers under the lock screen, where Back reaches it and the unlock opens it', async () => {
    signIn(true);
    const lock = TestBed.inject(AppLockService);
    await lock.unlockWithPin(PIN);
    await load('/dashboard');
    await router.navigateByUrl('/budgets');
    await settle();
    lock.lockNow();
    await settle();
    expect(router.url).toBe('/lock');

    location.back();
    await settle();

    expect(router.url).toBe('/lock');
    await unlock();
    expect(router.url).toBe('/budgets');
  });

  it('leaves a noted lost share and an expired one to the wizard where that is the first page', async () => {
    stash.takeExpired.and.returnValues(1, 0);
    await load(LOST);
    signIn(false);
    await settle();
    let noted = false;
    notifications.error.and.callFake(() => { noted = lostShareNoted(); });

    await router.navigateByUrl('/import/file');
    await settle();

    expect(noted).withContext('the note, as the wizard speaks').toBeTrue();
    expect(said()).toEqual(['import.shareLost']);
    expect(notifications.info).not.toHaveBeenCalled();
    expect(TestBed.inject(ShareIntakeService).takeExpired()).withContext('still there for the wizard').toBe(1);
  });

  it('keeps an expired share unsaid on the lock screen, and says it after the unlock joined to the lost one', async () => {
    stash.takeExpired.and.returnValues(1, 0);
    await load(LOST);
    signIn(true);
    await router.navigateByUrl('/dashboard');
    await settle();
    expect(notifications.info).withContext('on the lock screen').not.toHaveBeenCalled();

    await unlock();

    expect(notifications.info).not.toHaveBeenCalled();
    expect(said().length).toBe(1);
    expect(said()[0]).toMatch(/^import\.shareLost.*import\.shareExpired$/);
  });
});
