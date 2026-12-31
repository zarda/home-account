import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { of } from 'rxjs';

import en from '../../../../assets/i18n/en.json';
import { HouseholdSetupComponent } from './household-setup.component';
import {
  HOUSEHOLD_NAME_MAX_LENGTH,
  HouseholdError,
  HouseholdService
} from '../../../core/services/household.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PwaService } from '../../../core/services/pwa.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import {
  accessibleDescription,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  createTranslationStub,
  holdsShownWords,
  provideNoMotion
} from '../../../core/services/testing';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { HouseholdInvite, HouseholdMembership, LEDGER_COPY_FIELDS, MAX_HOUSEHOLDS_PER_ACCOUNT } from '../../../models';
import { HouseholdPageFocus } from '../household-focus';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';

const DAY = 24 * 60 * 60 * 1000;

function invite(overrides: Partial<HouseholdInvite> = {}): HouseholdInvite {
  const householdId = overrides.householdId ?? 'h1';
  return {
    id: `${householdId}_me`,
    householdId,
    householdCreatedAt: Timestamp.fromMillis(1_700_000_000_000),
    householdName: 'The Lins',
    inviterUid: 'owner-1',
    inviterName: 'Alex Lin',
    inviterEmail: 'alex@example.com',
    inviteeUid: 'me',
    inviteeEmail: 'me@example.com',
    locale: 'en',
    createdAt: Timestamp.fromMillis(Date.now() - DAY),
    expiresAt: Timestamp.fromMillis(Date.now() + 6 * DAY),
    mail: 'sent',
    ...overrides
  };
}

describe('HouseholdSetupComponent', () => {
  let fixture: ComponentFixture<HouseholdSetupComponent>;
  let receivedInvites: ReturnType<typeof signal<HouseholdInvite[]>>;
  let memberships: ReturnType<typeof signal<HouseholdMembership[]>>;
  let household: jasmine.SpyObj<Pick<HouseholdService, 'create' | 'accept' | 'decline'>>;
  let notification: jasmine.SpyObj<Pick<NotificationService, 'success' | 'error'>>;
  let analytics: jasmine.SpyObj<Pick<AnalyticsService, 'trackHouseholdAction'>>;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let formatDate: jasmine.Spy;
  let online: ReturnType<typeof signal<boolean>>;
  let afterSwapTo: jasmine.Spy;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const nameInput = (): HTMLInputElement => element().querySelector<HTMLInputElement>('input[name="householdName"]')!;
  const createButton = (): HTMLButtonElement => element().querySelector<HTMLButtonElement>('button.create-household')!;
  const inviteRows = (): HTMLElement[] => Array.from(element().querySelectorAll<HTMLElement>('.invite'));

  function render(): void {
    fixture.detectChanges();
  }

  /** Lets afterNextRender run: it fires on the app's own tick, which detectChanges alone does not run. */
  async function settleFocus(): Promise<void> {
    render();
    await fixture.whenStable();
    TestBed.tick();
  }

  const held = (button: HTMLButtonElement | null | undefined): boolean =>
    button?.getAttribute('aria-disabled') === 'true';

  /** Settles the service call a click started, and whatever it did after. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    render();
  }

  function typeName(value: string): void {
    const input = nameInput();
    input.value = value;
    input.dispatchEvent(new Event('input'));
    render();
  }

  async function submit(): Promise<void> {
    createButton().click();
    render();
    await settle();
  }

  beforeEach(async () => {
    receivedInvites = signal<HouseholdInvite[]>([]);
    memberships = signal<HouseholdMembership[]>([]);
    household = jasmine.createSpyObj('HouseholdService', ['create', 'accept', 'decline']);
    household.create.and.resolveTo('h-new');
    household.accept.and.resolveTo('The Lins');
    household.decline.and.resolveTo();
    notification = jasmine.createSpyObj('NotificationService', ['success', 'error']);
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackHouseholdAction']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    formatDate = jasmine.createSpy('formatDate').and.returnValue('Sep 30, 2026');
    online = signal(true);

    await TestBed.configureTestingModule({
      imports: [HouseholdSetupComponent],
      providers: [
        {
          provide: HouseholdService,
          useValue: {
            ...household,
            receivedInvites,
            memberships,
            liveMemberships: computed(() => memberships().filter(membership => !membership.ended))
          }
        },
        { provide: NotificationService, useValue: notification },
        { provide: AnalyticsService, useValue: analytics },
        { provide: MatDialog, useValue: dialog },
        { provide: DateFormatService, useValue: { formatDate } },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: PwaService, useValue: { isOnline: online } },
        HouseholdPageFocus,
        provideNoMotion()
      ]
    }).compileComponents();

    afterSwapTo = spyOn(TestBed.inject(HouseholdPageFocus), 'afterSwapTo');
    fixture = TestBed.createComponent(HouseholdSetupComponent);
    render();
  });

  describe('starting a household', () => {
    it('offers a labelled name field capped at the rules’ length', () => {
      expect(element().textContent).toContain('household.setup.createTitle');
      expect(element().querySelector('mat-label')?.textContent).toContain('household.setup.nameLabel');
      expect(nameInput().maxLength).toBe(HOUSEHOLD_NAME_MAX_LENGTH);
    });

    it('creates with a name of one character', async () => {
      typeName('A');
      await submit();

      expect(household.create).toHaveBeenCalledOnceWith('A');
    });

    it('creates with a name of sixty characters, trimmed', async () => {
      const name = 'x'.repeat(HOUSEHOLD_NAME_MAX_LENGTH);
      typeName(`  ${name}  `);
      await submit();

      expect(household.create).toHaveBeenCalledOnceWith(name);
    });

    it('hands focus to the page for the member view that replaces this setup', async () => {
      typeName('The Lins');
      await submit();

      expect(afterSwapTo).toHaveBeenCalledOnceWith('member');
    });

    it('keeps focus on the button, and asks for no swap, when the service refuses', async () => {
      household.create.and.rejectWith(new HouseholdError('household.errors.offline'));
      typeName('The Lins');
      createButton().focus();
      await submit();

      expect(afterSwapTo).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(createButton());
    });

    it('confirms the household, and clears the field', async () => {
      typeName('The Lins');
      await submit();

      expect(notification.success).toHaveBeenCalledOnceWith('household.setup.created');
      expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'create' });
      expect(nameInput().value).toBe('');
      expect(element().querySelector('mat-error')).withContext('the cleared field is not refused').toBeNull();
    });

    it('refuses a name that is only spaces inline, without asking the service', async () => {
      typeName('   ');
      await submit();

      expect(household.create).not.toHaveBeenCalled();
      expect(element().querySelector('mat-error')?.textContent).toContain(
        `household.errors.name:${JSON.stringify({ max: HOUSEHOLD_NAME_MAX_LENGTH })}`
      );
      expect(notification.error).not.toHaveBeenCalled();
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
    });

    it('refuses an empty name inline too', async () => {
      await submit();

      expect(household.create).not.toHaveBeenCalled();
      expect(element().querySelector('mat-error')).not.toBeNull();
    });

    it('refuses a name longer than the rules allow', async () => {
      typeName('x'.repeat(HOUSEHOLD_NAME_MAX_LENGTH + 1));
      await submit();

      expect(household.create).not.toHaveBeenCalled();
      expect(element().querySelector('mat-error')).not.toBeNull();
    });

    it('shows a refusal in the words the service gave it', async () => {
      household.create.and.rejectWith(new HouseholdError('household.errors.tooMany'));
      typeName('The Lins');
      await submit();

      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.tooMany');
      expect(analytics.trackHouseholdAction).withContext('only a success is counted').not.toHaveBeenCalled();
      expect(nameInput().value).withContext('the name survives a refusal').toBe('The Lins');
    });

    it('shows the offline refusal as the service words it', async () => {
      household.create.and.rejectWith(new HouseholdError('household.errors.offline'));
      typeName('The Lins');
      await submit();

      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
    });

    it('says to reload when the failure the service worded was a shut-down client (#675)', async () => {
      household.create.and.rejectWith(new HouseholdError('errors.generic', { cause: new ClientShutDownError() }));
      typeName('The Lins');
      await submit();

      expect(notification.error).toHaveBeenCalledOnceWith('insights.clientGoneTitle');
    });

    it('shows any other failure as the generic copy', async () => {
      household.create.and.rejectWith(new Error('User not authenticated'));
      typeName('The Lins');
      await submit();

      expect(notification.error).toHaveBeenCalledOnceWith('errors.generic');
    });

    it('does not start a second create while one is running', async () => {
      let finish!: (id: string) => void;
      household.create.and.returnValue(new Promise<string>(resolve => (finish = resolve)));
      typeName('The Lins');
      createButton().click();
      render();

      expect(held(createButton())).toBe(true);
      expect(createButton().disabled).toBe(false);
      createButton().click();
      element().querySelector('form')!.dispatchEvent(new Event('submit'));
      render();

      expect(household.create).toHaveBeenCalledTimes(1);
      finish('h-new');
      await settle();

      expect(held(createButton())).toBe(false);
    });
  });

  describe('at the most households one account can hold', () => {
    const note = (): HTMLElement | null => element().querySelector<HTMLElement>('.setup-limit');
    const tooMany = `household.errors.tooMany:${JSON.stringify({ max: MAX_HOUSEHOLDS_PER_ACCOUNT })}`;

    function holding(live: number, ended = 0): void {
      const entry = (n: number, isEnded: boolean): HouseholdMembership => ({
        householdId: `h${n}`,
        name: `Home ${n}`,
        role: 'member',
        since: Timestamp.fromMillis(1_700_000_000_000 + n),
        joinedAt: Timestamp.fromMillis(1_700_000_000_000 + n),
        ended: isEnded
      });
      memberships.set([
        ...Array.from({ length: live }, (_, n) => entry(n, false)),
        ...Array.from({ length: ended }, (_, n) => entry(live + n, true))
      ]);
      render();
    }

    it('says so before anything is tried, in the words a refusal would use', () => {
      holding(MAX_HOUSEHOLDS_PER_ACCOUNT);

      expect(note()?.textContent?.trim()).toBe(tooMany);
    });

    it('says nothing one below it, nor for memberships that have ended', () => {
      holding(MAX_HOUSEHOLDS_PER_ACCOUNT - 1, 3);

      expect(note()).toBeNull();
    });

    it('still leaves the create to the service, which counts on the server, and shows its refusal', async () => {
      holding(MAX_HOUSEHOLDS_PER_ACCOUNT);
      household.create.and.rejectWith(new HouseholdError(tooMany));
      typeName('One more');
      await submit();

      expect(household.create).toHaveBeenCalledOnceWith('One more');
      expect(notification.error).toHaveBeenCalledOnceWith(tooMany);
      expect(afterSwapTo).not.toHaveBeenCalled();
    });

    it('still leaves a join to the service, and shows its refusal', async () => {
      holding(MAX_HOUSEHOLDS_PER_ACCOUNT);
      receivedInvites.set([invite()]);
      household.accept.and.rejectWith(new HouseholdError(tooMany));
      render();
      inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-accept')!.click();
      render();
      await settle();

      expect(household.accept).toHaveBeenCalledOnceWith('h1');
      expect(notification.error).toHaveBeenCalledOnceWith(tooMany);
    });
  });

  describe('invites for you', () => {
    it('says there are none', () => {
      expect(inviteRows().length).toBe(0);
      expect(element().textContent).toContain('household.setup.invitesTitle');
      expect(element().textContent).toContain('household.setup.noInvites');
    });

    it('lists each invite with its household, its inviter and its expiry', () => {
      const pending = invite();
      receivedInvites.set([pending, invite({ householdId: 'h2', householdName: 'Flat 4B', inviterName: 'Sam' })]);
      render();

      expect(inviteRows().length).toBe(2);
      const first = inviteRows()[0].textContent ?? '';
      expect(first).toContain('The Lins');
      expect(first).toContain(`household.setup.invitedBy:${JSON.stringify({ name: 'Alex Lin' })}`);
      expect(first).toContain(`household.setup.expires:${JSON.stringify({ date: 'Sep 30, 2026' })}`);
      expect(formatDate).toHaveBeenCalledWith(pending.expiresAt);
      expect(inviteRows()[1].textContent).toContain('Flat 4B');
      expect(element().textContent).not.toContain('household.setup.noInvites');
    });

    it('leaves out the inviter when the invite carries no name for them', () => {
      receivedInvites.set([invite({ inviterName: '' })]);
      render();

      expect(inviteRows()[0].textContent).not.toContain('household.setup.invitedBy');
    });

    it('names the address the inviter signs in with, which their provider verified', () => {
      receivedInvites.set([invite()]);
      render();

      const row = inviteRows()[0];
      expect(row.querySelector('.invite-from')?.textContent)
        .toContain(`household.setup.invitedFrom:${JSON.stringify({ email: 'alex@example.com' })}`);
      expect(row.textContent).not.toContain('household.setup.inviterUnverified');
    });

    it('says plainly when the inviter has no verified address, whatever name they gave', () => {
      receivedInvites.set([invite({ inviterEmail: null }), invite({ householdId: 'h2', inviterEmail: undefined })]);
      render();

      for (const row of inviteRows()) {
        expect(row.textContent).toContain(`household.setup.invitedBy:${JSON.stringify({ name: 'Alex Lin' })}`);
        expect(row.querySelector('.invite-from.is-unverified')?.textContent).toContain('household.setup.inviterUnverified');
        expect(row.textContent).not.toContain('household.setup.invitedFrom');
      }
    });

    it('says when an invite has expired, and offers only to decline it', () => {
      receivedInvites.set([invite({ expiresAt: Timestamp.fromMillis(Date.now() - DAY) })]);
      render();

      const row = inviteRows()[0];
      expect(row.textContent).toContain(`household.setup.expired:${JSON.stringify({ date: 'Sep 30, 2026' })}`);
      expect(row.querySelector('button.invite-accept')).toBeNull();
      expect(row.querySelector('button.invite-decline')).not.toBeNull();
    });

    it('names each invite’s buttons by its household and its inviter, and describes them by nothing that repeats either', () => {
      receivedInvites.set([invite()]);
      render();

      const row = inviteRows()[0];
      const name = JSON.stringify({ name: 'The Lins', inviter: 'Alex Lin' });
      for (const [selector, key] of [['button.invite-accept', 'acceptNamedFrom'], ['button.invite-decline', 'declineNamedFrom']]) {
        const control = row.querySelector(selector);
        expect(control?.getAttribute('aria-label')).withContext(selector).toBe(`household.setup.${key}:${name}`);
        expect(control?.hasAttribute('aria-describedby')).withContext(selector).toBeFalse();
      }
    });

    it('names the buttons of an invite whose inviter gave no name by its household alone', () => {
      receivedInvites.set([invite({ inviterName: '  ' })]);
      render();

      const row = inviteRows()[0];
      const name = JSON.stringify({ name: 'The Lins' });
      for (const [selector, key] of [['button.invite-accept', 'acceptNamed'], ['button.invite-decline', 'declineNamed']]) {
        const control = row.querySelector(selector);
        expect(control?.getAttribute('aria-label')).withContext(selector).toBe(`household.setup.${key}:${name}`);
        expect(control?.hasAttribute('aria-describedby')).withContext(selector).toBeFalse();
      }
    });

    describe('in the words a reader sees', () => {
      function renderIn(l: SupportedLocale): void {
        fixture.destroy();
        (fixture.nativeElement as HTMLElement).remove();
        Object.assign(TestBed.inject(TranslationService), catalogTranslationStub(l));
        fixture = TestBed.createComponent(HouseholdSetupComponent);
        render();
      }

      const shownBy = (control: Element): string =>
        control.querySelector('.mdc-button__label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

      for (const l of ['en', 'ja', 'tc'] as const) {
        it(`names each Accept and Decline by its household and the words they show, in ${l}`, () => {
          const t = catalogTranslator(l);
          const strict = catalogTranslator(l, { strict: true });
          receivedInvites.set([invite(), invite({ householdId: 'h2', householdName: 'Flat 4B', inviterName: 'Sam' })]);
          renderIn(l);
          const households = ['The Lins', 'Flat 4B'];
          const inviters = ['Alex Lin', 'Sam'];
          expect(inviteRows().length).withContext('both invites').toBe(2);

          inviteRows().forEach((row, i) => {
            for (const [selector, key] of [['button.invite-accept', 'accept'], ['button.invite-decline', 'decline']] as const) {
              const control = row.querySelector<HTMLButtonElement>(selector);
              expect(control).withContext(`${households[i]}'s ${key}`).not.toBeNull();
              const name = accessibleName(control!);
              const shown = shownBy(control!);
              expect(shown).withContext(`${households[i]}'s ${key} shows its word`).toBe(t(`household.setup.${key}`));
              expect(name).withContext(`"${name}" names ${households[i]}`).toContain(households[i]);
              expect(holdsShownWords(name, shown, l)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
              expect(accessibleDescription(control!))
                .withContext(`"${name}" is described by nothing that repeats ${households[i]}`)
                .toBe('');
              expect(name).toBe(strict(`household.setup.${key}NamedFrom`, { name: households[i], inviter: inviters[i] }));
              expect(name).withContext(`"${name}" names ${inviters[i]}`).toContain(inviters[i]);
            }
          });
        });

        it(`tells two invites from households of one name apart by their inviters, on Accept and on Decline, in ${l}`, () => {
          receivedInvites.set([invite(), invite({ householdId: 'h2', inviterName: 'Sam' })]);
          renderIn(l);

          for (const selector of ['button.invite-accept', 'button.invite-decline']) {
            const names = inviteRows().map(row => accessibleName(row.querySelector<HTMLButtonElement>(selector)!));
            expect(new Set(names).size).withContext(names.join(' | ')).toBe(2);
          }
        });
      }
    });

    describe('accepting', () => {
      beforeEach(() => {
        receivedInvites.set([invite()]);
        render();
      });

      const accept = async (): Promise<void> => {
        inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-accept')!.click();
        render();
        await settle();
      };

      const dialogData = (): ConfirmDialogData =>
        (dialog.open.calls.mostRecent().args[1] as { data: ConfirmDialogData }).data;

      it('first discloses what the other members will see', async () => {
        dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
        await accept();

        expect(dialog.open).toHaveBeenCalledTimes(1);
        expect(dialog.open.calls.mostRecent().args[0]).toBe(ConfirmDialogComponent);
        expect(dialogData().title).toBe(`household.setup.acceptTitle:${JSON.stringify({ name: 'The Lins' })}`);
        const from = `household.setup.acceptFrom:${JSON.stringify({ email: 'alex@example.com' })}`;
        expect(dialogData().message).toBe(`household.setup.acceptDisclosure:${JSON.stringify({ from, name: 'The Lins' })}`);
        expect(dialogData().confirmLabel).toBe('household.setup.acceptConfirm');
      });

      it('says in the disclosure when the inviter has no verified address', async () => {
        receivedInvites.set([invite({ inviterEmail: null })]);
        render();
        dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
        await accept();

        const from = 'household.setup.acceptFromUnverified';
        expect(dialogData().message).toBe(`household.setup.acceptDisclosure:${JSON.stringify({ from, name: 'The Lins' })}`);
      });

      it('cannot start offline: the offline refusal comes before the disclosure', async () => {
        online.set(false);
        await accept();

        expect(dialog.open).not.toHaveBeenCalled();
        expect(household.accept).not.toHaveBeenCalled();
        expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
      });

      describe('the disclosure copy', () => {
        /**
         * The disclosure in English, the catalog every other locale is kept at
         * parity with: the one place a joiner learns that the others read only
         * the rows shared, and of each only the fields a ledger copy carries.
         */
        const copy = en.household.setup.acceptDisclosure;

        it('keeps the sender line first and names the household', () => {
          expect(copy).toContain('{{name}}');
          expect(copy).toMatch(/^\{\{from\}\} /);
        });

        it('says only the rows the joiner chooses to share are seen', () => {
          expect(copy).toContain('only the transactions you choose to share');
        });

        /**
         * Every field a copy carries is either named here by the word the
         * disclosure uses for it, or null for why it shows nothing of the
         * row: who wrote the copy and when (memberUid, gen, pv, updatedAt),
         * which row it copies (sourceId), and goalId, which ties the copy
         * to one of the household's own goals. sourceId is the row's id:
         * an auto-id or a 32-hex digest, which is what the app names a row
         * with now, tells nothing, but an id named earlier does — a
         * recurring posting's `rec-{ruleId}-{ms}` groups one rule's
         * postings, and a queued scan's `img_{ms}_{random}-{index}` dates
         * the scan and ties its rows together — and a row drained from an
         * entry the previous build queued still gets the latter. bucket and
         * bucketGroup are the category's nearest built-in ancestor and its
         * top-level group, so they reveal the category. Keyed by the field
         * list itself, a field added to a copy does not compile here until
         * it is classified.
         */
        const WORD: Record<(typeof LEDGER_COPY_FIELDS)[number], string | null> = {
          memberUid: null,
          sourceId: null,
          gen: null,
          pv: null,
          updatedAt: null,
          goalId: null,
          type: 'type',
          amount: 'amount',
          currency: 'currency',
          date: 'date',
          description: 'description',
          categoryId: 'category',
          category: 'category',
          bucket: 'category',
          bucketGroup: 'category'
        };

        it('names every field a copy reveals', () => {
          for (const field of LEDGER_COPY_FIELDS) {
            const word = WORD[field];
            if (word) expect(copy).withContext(field).toContain(word);
          }
        });

        it('names what a copy never reveals', () => {
          const never = copy.slice(copy.indexOf('never'));
          for (const word of ['note', 'receipts', 'tags', 'place']) {
            expect(never).withContext(word).toContain(word);
          }
        });

        it('says a later joiner sees what was already shared, and unsharing takes a row out', () => {
          expect(copy).toContain('Anyone who joins later');
          expect(copy).toContain('already shared');
          expect(copy).toMatch(/stop sharing a transaction and it leaves the household/i);
          expect(copy).toMatch(/nobody can change/i);
        });

        it('does not promise every row, the receipt links or the personal plans', () => {
          for (const phrase of ['all your transactions', 'past and future', 'receipt photos', 'budgets and goals']) {
            expect(copy).withContext(phrase).not.toContain(phrase);
          }
        });
      });

      it('does not join when the disclosure is dismissed', async () => {
        dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
        await accept();

        expect(household.accept).not.toHaveBeenCalled();
        expect(notification.success).not.toHaveBeenCalled();
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('does not join when the disclosure closes without an answer', async () => {
        dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
        await accept();

        expect(household.accept).not.toHaveBeenCalled();
      });

      it('joins on a confirm, and says so', async () => {
        await accept();

        expect(household.accept).toHaveBeenCalledOnceWith('h1');
        expect(notification.success).toHaveBeenCalledOnceWith(
          `household.setup.joined:${JSON.stringify({ name: 'The Lins' })}`
        );
        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'accept' });
        expect(afterSwapTo).toHaveBeenCalledOnceWith('member');
      });

      it("names the household as it is called now, not as the invite was sent, in the page it joins", async () => {
        household.accept.and.resolveTo('Chen & Lee');
        await accept();

        expect(notification.success).toHaveBeenCalledOnceWith(
          `household.setup.joined:${JSON.stringify({ name: 'Chen & Lee' })}`
        );
      });

      it('says to reload when the failure to join the service worded was a shut-down client (#675)', async () => {
        household.accept.and.rejectWith(new HouseholdError('errors.generic', { cause: new ClientShutDownError() }));
        await accept();

        expect(notification.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
        expect(notification.success).not.toHaveBeenCalled();
      });

      for (const key of [
        'household.errors.expired',
        'household.errors.inviteGone',
        'household.errors.tooMany',
        'household.errors.offline'
      ]) {
        it(`shows ${key} when the service refuses with it`, async () => {
          household.accept.and.rejectWith(new HouseholdError(key));
          await accept();

          expect(notification.error).toHaveBeenCalledOnceWith(key);
          expect(notification.success).not.toHaveBeenCalled();
          expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
          expect(afterSwapTo).not.toHaveBeenCalled();
        });
      }

      it('shows any other failure as the generic copy', async () => {
        household.accept.and.rejectWith(new Error('boom'));
        await accept();

        expect(notification.error).toHaveBeenCalledOnceWith('errors.generic');
      });
    });

    describe('declining', () => {
      beforeEach(() => {
        receivedInvites.set([invite()]);
        render();
      });

      const decline = async (): Promise<void> => {
        inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-decline')!.click();
        render();
        await settle();
      };

      it('declines that household’s invite, and says so', async () => {
        await decline();

        expect(household.decline).toHaveBeenCalledOnceWith('h1');
        expect(dialog.open).not.toHaveBeenCalled();
        expect(notification.success).toHaveBeenCalledOnceWith('household.setup.declined');
        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'decline' });
      });

      it('shows the offline refusal as the service words it', async () => {
        household.decline.and.rejectWith(new HouseholdError('household.errors.offline'));
        await decline();

        expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('shows any other failure as the generic copy', async () => {
        household.decline.and.rejectWith(new Error('boom'));
        await decline();

        expect(notification.error).toHaveBeenCalledOnceWith('errors.generic');
      });

      it('holds both buttons while an answer is on its way', async () => {
        let finish!: () => void;
        household.decline.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
        inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-decline')!.click();
        render();

        const buttons = Array.from(inviteRows()[0].querySelectorAll('button'));
        expect(buttons.length).toBe(2);
        expect(buttons.every(button => held(button))).toBe(true);
        buttons.forEach(button => button.click());
        render();
        expect(household.decline).toHaveBeenCalledTimes(1);
        expect(dialog.open).not.toHaveBeenCalled();

        finish();
        await settle();

        expect(Array.from(inviteRows()[0].querySelectorAll('button')).every(button => !held(button))).toBe(true);
      });

      it("moves focus to the list's heading once the declined invite's row goes", async () => {
        const declineButton = inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-decline')!;
        declineButton.focus();
        await decline();
        expect(document.activeElement).withContext('held, the button keeps focus until its row goes').toBe(declineButton);

        receivedInvites.set([]);
        await settleFocus();

        const heading = element().querySelector<HTMLElement>('#household-invites-title');
        expect(document.activeElement).toBe(heading);
        expect(heading?.getAttribute('tabindex')).withContext('script can focus it, Tab does not').toBe('-1');
      });

      it("leaves focus where the viewer moved it while the declined invite's row was going", async () => {
        const elsewhere = document.body.appendChild(document.createElement('button'));
        elsewhere.type = 'button';
        try {
          inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-decline')!.focus();
          await decline();
          elsewhere.focus();

          receivedInvites.set([]);
          await settleFocus();

          expect(inviteRows().length).withContext('the declined invite, gone').toBe(0);
          expect(document.activeElement).toBe(elsewhere);
        } finally {
          elsewhere.remove();
        }
      });

      it('keeps focus on Decline when the service refuses', async () => {
        household.decline.and.rejectWith(new HouseholdError('household.errors.offline'));
        const declineButton = inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-decline')!;
        declineButton.focus();
        await decline();
        await settleFocus();

        expect(document.activeElement).toBe(declineButton);
        expect(held(declineButton)).toBe(false);
      });
    });
  });
});
