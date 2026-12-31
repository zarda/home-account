import { DestroyRef, Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { Subscription, map } from 'rxjs';
import { Timestamp, deleteField, serverTimestamp } from '@angular/fire/firestore';
import type { FunctionsError } from '@angular/fire/functions';
import { DocumentWithMetadata, FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { ClientGoneService } from './client-gone.service';
import { PwaService } from './pwa.service';
import { HeldAnswer, StaleReadsService } from './stale-reads.service';
import { TranslationService } from './translation.service';
import { HOUSEHOLD_INVITE_CALLABLE, HouseholdInviteResponse } from './household-invite-callable';
import { clearLedgerDeviceState } from './ledger-journal';
import { clearKeptDeletes } from './pending-delete-store';
import type { LedgerShareProgress, LedgerShareService } from './ledger-share.service';
import {
  Household,
  HouseholdInvite,
  HouseholdMember,
  HouseholdMemberIdentity,
  HouseholdMembership,
  LEDGER_PURGE_CHUNK,
  LEDGER_QUERY_SHAPES,
  MAX_HOUSEHOLDS_PER_ACCOUNT,
  isMemberPhotoUrl
} from '../../models';
import { errorCode, isRefused, readFailed } from '../utils/firebase-error.utils';
import { givenName, namelessOrdinals } from '../utils/person-name.utils';
import {
  HouseholdIndexData as IndexData,
  chunked,
  clampText,
  isStamp,
  joinedFirst,
  sameStamp,
  toMembership
} from '../utils/household-index.utils';
import { swallowed } from '../utils/swallowed.utils';

/** firestore.rules, householdNameValid. */
export const HOUSEHOLD_NAME_MAX_LENGTH = 60;

/**
 * Whether a household name is one the rules accept once trimmed, as it is
 * stored. Every form that takes a name judges it by this, as the service
 * does before it writes one.
 */
export function householdNameValid(name: string): boolean {
  const length = name.trim().length;
  return length > 0 && length <= HOUSEHOLD_NAME_MAX_LENGTH;
}

/** householdNameValid as a form control's validator. */
export function householdNameValidator(control: AbstractControl<string>): ValidationErrors | null {
  return householdNameValid(control.value) ? null : { householdName: true };
}

/**
 * The longest address the invite callable accepts: MAX_EMAIL_LENGTH in
 * functions/src/household-invite.ts, a separate build. The functions test
 * household-client-mirrors.test.ts fails when the two differ.
 */
const INVITE_EMAIL_MAX_LENGTH = 254;

/**
 * Whether an address, trimmed as invite() sends it, has the shape the invite
 * callable accepts (normalizeInviteEmail in functions/src/household-invite.ts):
 * something on both sides of exactly one @, no space or control character,
 * at most INVITE_EMAIL_MAX_LENGTH characters. A form judging by it never
 * refuses what the callable would take, nor sends what it would only refuse.
 */
export function inviteEmailValid(email: string): boolean {
  const address = email.trim();
  const parts = address.split('@');
  return (
    address.length > 0 &&
    address.length <= INVITE_EMAIL_MAX_LENGTH &&
    !hasSpaceOrControl(address) &&
    parts.length === 2 &&
    !!parts[0] &&
    !!parts[1]
  );
}

function hasSpaceOrControl(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f || /\s/.test(char)) return true;
  }
  return false;
}

/**
 * Where this device remembers the household last selected for an account.
 * A convenience only: storage that is missing or refuses leaves the default
 * selection, the earliest joined live membership.
 */
export function householdSelectionKey(uid: string): string {
  return `household.selected.${uid}`;
}

function readSelection(uid: string): string | null {
  try {
    return localStorage.getItem(householdSelectionKey(uid));
  } catch {
    return null;
  }
}

/**
 * Remembers the household selected on this device. A store that refuses the write is let go: the
 * selection still holds for this session, and only the next visit loses it.
 */
function writeSelection(uid: string, householdId: string): void {
  try {
    localStorage.setItem(householdSelectionKey(uid), householdId);
  } catch (error) {
    swallowed(error, 'the selection still holds for this session, and only the next visit loses it');
  }
}

/**
 * Forgets the household selected on this device. A refusal is let go: storage this client cannot
 * reach is storage it cannot erase either.
 */
function forgetSelection(uid: string): void {
  try {
    localStorage.removeItem(householdSelectionKey(uid));
  } catch (error) {
    swallowed(error, 'storage this client cannot reach is storage it cannot erase either');
  }
}

/** firestore.rules, memberShapeValid. */
const MEMBER_NAME_MAX_LENGTH = 100;

/**
 * The most documents one commit deletes. Firestore allows the rules twenty
 * document lookups per commit, and the owner's delete of another member's
 * document looks up only the household, so four stays well inside that.
 * Invite deletes make no lookups and share the size only for simplicity.
 */
export const HOUSEHOLD_COMMIT_CHUNK = 4;

/**
 * The rules judge an invite's expiry by the server's clock. After a refused
 * join, an invite within this much of its expiry by the device's clock is
 * taken to have expired, so a device clock running up to this far behind
 * still names the right reason.
 */
const EXPIRY_CLOCK_MARGIN_MS = 15 * 60 * 1000;

const INVITES = 'householdInvites';

/**
 * The index entries marked ended: an inequality matches only a document
 * that holds the field, and endedAt is only ever a timestamp.
 */
const ENDED_ENTRIES = { field: 'endedAt', op: '>' as const, value: new Timestamp(0, 0) };

/**
 * The selected household's view:
 * - `idle` before connect().
 * - `loading` until the account's index has answered and, for the selected
 *   household, the household and its members have both answered. Online, a
 *   null the local cache alone answers for the selected household's own
 *   member document, or for its household, is part of the wait: the
 *   server's answer follows.
 * - `notLoaded` offline, while that cache null is all there is: nothing of
 *   the household is on this device, which says nothing of the membership
 *   the index lists.
 * - `none` with no live membership to show: the index lists none, or the
 *   server says the selected one's own member document, or its household,
 *   is gone.
 * - `member` with one. An owner's sentInvites() is not part of it and can
 *   trail it by a round trip.
 * - `unavailable` when the household or members read failed before its
 *   own first answer, for a reason other than the rules ending the
 *   membership, with the member view not yet heard. One that fails after
 *   an answer is held (`StaleReadsService.hold`): the last view stays,
 *   under the shell's stale line. Also when the read of the account's
 *   index failed before its first answer, was refused while the account
 *   is signed in, or ended on a client that shut down, as the own member
 *   read's ending on such a client does too: with no index there is no
 *   saying which households the account is in, and `none` would offer a
 *   member the set-up. An index read that fails after an answer is held
 *   like the others and changes no status.
 */
export type HouseholdStatus = 'idle' | 'loading' | 'notLoaded' | 'none' | 'member' | 'unavailable';

/** A refusal or failure whose message is already in the user's language. */
export class HouseholdError extends Error {
  override name = 'HouseholdError';
}

/**
 * A removal whose member is out of the household, and the rows they shared
 * into it not all purged: purgeRemoved finishes it.
 */
export class HouseholdPurgeError extends HouseholdError {
  override name = 'HouseholdPurgeError';
}

/**
 * An ending of the account's own membership (a leave, a dissolve) that
 * landed, the membership over, with the rows the account shared into the
 * household not all taken out, or its index entry left: the next tidy
 * finishes it, from the entry.
 */
export class HouseholdCleanupError extends HouseholdError {
  override name = 'HouseholdCleanupError';
}

/**
 * The household an action was asked for, as the page showed it when the
 * action began: its id, and its generation.
 */
export type HouseholdTarget = Pick<Household, 'id' | 'createdAt'>;

/**
 * What the server says of one index entry's membership:
 * - `live`: the own member document of the entry's generation, in a
 *   household of that generation;
 * - `orphan`: that member document, with its household gone or re-formed;
 * - `gone`: no member document of the entry's generation.
 */
type MembershipState = 'live' | 'orphan' | 'gone';

const profilePath = (uid: string) => `users/${uid}`;
const indexCollectionPath = (uid: string) => `users/${uid}/households`;
const indexPath = (uid: string, householdId: string) => `${indexCollectionPath(uid)}/${householdId}`;
const householdPath = (householdId: string) => `households/${householdId}`;
const membersPath = (householdId: string) => `households/${householdId}/members`;
const memberPath = (householdId: string, uid: string) => `${membersPath(householdId)}/${uid}`;
const invitePath = (inviteId: string) => `${INVITES}/${inviteId}`;

/** The owner the household's held reads are warned of under, when one stops after it answered. */
const HELD_AS = 'HouseholdService';

/**
 * A document read's snapshot as a held read's answer: the snapshot whole,
 * since the household reads its flags, and the server's when the listener is
 * in sync with it.
 */
function heldAnswer<T>(snapshot: DocumentWithMetadata<T>): HeldAnswer<DocumentWithMetadata<T>> {
  return { value: snapshot, fromServer: !snapshot.fromCache };
}
const budgetsPath = (householdId: string) => `${householdPath(householdId)}/budgets`;
const goalsPath = (householdId: string) => `${householdPath(householdId)}/goals`;
const contributionsPath = (householdId: string, goalId: string) => `${goalsPath(householdId)}/${goalId}/contributions`;

/** The field every household plan and contribution holds its generation in. */
const [[PLAN_GENERATION]] = LEDGER_QUERY_SHAPES.activeBudgets.fields;
const inviteIdOf = (householdId: string, uid: string) => `${householdId}_${uid}`;

function millisOf(value: unknown): number {
  return isStamp(value) ? value.toMillis() : 0;
}

/** Two readings of one index entry as the same join: every join stamps joinedAt afresh. */
function sameJoin(a: IndexData, b: IndexData): boolean {
  return sameStamp(a.since, b.since) && sameStamp(a.joinedAt, b.joinedAt);
}

function newestFirst(a: HouseholdInvite, b: HouseholdInvite): number {
  return millisOf(b.createdAt) - millisOf(a.createdAt) || a.id.localeCompare(b.id);
}

function ownerThenJoined(a: HouseholdMember, b: HouseholdMember): number {
  if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
  return millisOf(a.joinedAt) - millisOf(b.joinedAt) || a.uid.localeCompare(b.uid);
}

/**
 * Households (#71): forming, joining, leaving, managing and dissolving them,
 * and the live view of the caller's own memberships.
 *
 * An account holds up to MAX_HOUSEHOLDS_PER_ACCOUNT memberships, each listed
 * by an entry in its own index (users/{uid}/households), which the rules tie
 * to its member document and which only the account reads. The index is the
 * one place the account's client finds every household it belongs to. One
 * of them is the selected household, and the per-household view (the
 * household, its members, the owner's sent invites) follows that one only.
 *
 * Nothing listens until a page calls connect(), and the last disconnect()
 * closes every listener: a root service holding a session-long listener would
 * outlive the page and keep streaming into sign-out and account deletion
 * (ADR 0009). For the selected household, the caller's own member document
 * is the anchor. It is the one household document always readable to its
 * owner, so its server-confirmed absence is the only thing that says access
 * was lost; the household, the members and the sent invites are listened to
 * only while it is live, and a refusal of any of them is the rules ending
 * the membership, not a fault.
 *
 * Every write is refused offline before it starts: a transaction needs the
 * server, and a household commit left queued would land long after the
 * state it was decided on. Each write is shaped for firestore.rules exactly:
 * the rules, not this service, decide who may do what. A membership ends in
 * a fixed order: its member document goes and its index entry is marked
 * ended in one commit, the rows the account shared into the household are
 * taken out, and the entry itself goes last.
 */
@Injectable({ providedIn: 'root' })
export class HouseholdService {
  private readonly firestore = inject(FirestoreService);
  private readonly auth = inject(AuthService);
  private readonly client = inject(ClientGoneService);
  private readonly pwa = inject(PwaService);
  private readonly staleReads = inject(StaleReadsService);
  private readonly translation = inject(TranslationService);
  private readonly inviteCallable = inject(HOUSEHOLD_INVITE_CALLABLE);
  private readonly injector = inject(Injector);

  private readonly connected = signal(false);
  /** The account's index as its listener last answered; undefined until it has. */
  private readonly index = signal<HouseholdMembership[] | undefined>(undefined);
  /**
   * The index listener ended on a failed read, or on a client that shut
   * down (#675). The index keeps what it last answered, or stays unanswered;
   * only closeListeners clears this, so a retry or another account starts
   * clean.
   */
  private readonly indexFailed = signal(false);
  /** The household asked for on this device: select(), or the one remembered. */
  private readonly preferred = signal<string | null>(null);
  /** Undefined while unknown, null when there is no member document. */
  private readonly ownMemberDoc = signal<HouseholdMember | null | undefined>(undefined);
  /** The own member document's null came from the local cache alone (setOwnMemberDoc). */
  private readonly ownUncached = signal(false);
  /** Undefined while unknown, null when refused or absent. */
  private readonly householdDoc = signal<Household | null | undefined>(undefined);
  /** The household document's null came from the local cache alone (setHouseholdDoc). */
  private readonly householdUncached = signal(false);
  /** Undefined until the members listener first answers. */
  private readonly memberDocs = signal<HouseholdMember[] | undefined>(undefined);
  /** The household or members listener failed for a reason other than a refusal. */
  private readonly membershipFailed = signal(false);
  private readonly receivedDocs = signal<HouseholdInvite[]>([]);
  private readonly sentDocs = signal<HouseholdInvite[]>([]);
  private readonly lostSet = signal<ReadonlySet<string>>(new Set());
  /** The selected household's own member document as the server last confirmed it, while live. */
  private readonly confirmedOwn = signal<{ householdId: string; member: HouseholdMember } | null>(null);

  /** Every membership the account's index lists, earliest joined first. */
  readonly memberships = computed<HouseholdMembership[]>(() => this.index() ?? []);
  /** The memberships not marked ended, in the same order. */
  readonly liveMemberships = computed(() => this.memberships().filter(m => !m.ended));

  /**
   * The household the per-household view follows: the one asked for on this
   * device while it is a live membership, else the earliest joined live one;
   * null with none.
   */
  readonly selectedHouseholdId = computed<string | null>(() => {
    const live = this.liveMemberships();
    const preferred = this.preferred();
    return live.find(m => m.householdId === preferred)?.householdId ?? live[0]?.householdId ?? null;
  });

  /**
   * The read of the account's memberships failed, so `unavailable` says
   * nothing of any one household: the page words its notice by this, keeps
   * the address it was asked for and holds its tidy back.
   */
  readonly membershipsFailed = this.indexFailed.asReadonly();

  readonly status = computed<HouseholdStatus>(() => {
    if (!this.connected()) return 'idle';
    if (this.indexFailed()) return 'unavailable';
    if (this.index() === undefined) return 'loading';
    if (!this.selectedHouseholdId()) return 'none';
    const own = this.ownMemberDoc();
    if (own === undefined) return 'loading';
    if (own === null) return this.ownUncached() ? this.uncachedStatus() : 'none';
    const household = this.householdDoc();
    if (household === null) return this.householdUncached() ? this.uncachedStatus() : 'none';
    if (household && this.memberDocs()) return 'member';
    return this.membershipFailed() ? 'unavailable' : 'loading';
  });

  readonly household = computed(() => (this.status() === 'member' ? this.householdDoc() ?? null : null));
  readonly ownMember = computed(() => (this.status() === 'member' ? this.ownMemberDoc() ?? null : null));
  /** The owner first, then by joining order. */
  readonly members = computed(() => (this.status() === 'member' ? this.memberDocs() ?? [] : []));
  /**
   * The number each member who gave no name goes by, by uid, while two or
   * more gave none: their place among the nameless of `members`. Three
   * places read it, so "A member (1)" is one person in each: the members
   * list, the overview's member lines and a goal's contributions. A shared
   * row's chip on the overview carries no number.
   */
  readonly memberListNumbers = computed<ReadonlyMap<string, number>>(() => namelessOrdinals(this.members()));
  readonly isOwner = computed(() => this.ownMember()?.role === 'owner');
  /** Invites addressed to the account, newest first. */
  readonly receivedInvites = this.receivedDocs.asReadonly();
  /** The owner's pending invites into the selected household, newest first. */
  readonly sentInvites = computed(() => {
    const household = this.household();
    if (!household || !this.isOwner()) return [];
    return this.sentDocs().filter(invite => invite.householdId === household.id);
  });
  /**
   * The households whose membership, seen live in this session, the server
   * confirmed gone: a removal, or a dissolve by the owner. Never one the
   * caller is ending itself, nor anything the cache says. A household leaves
   * the set when it is seen live again, or when another membership is seen
   * live once the index no longer lists it as live. One the account's own
   * leave or dissolve answered leaves once the index no longer lists it as
   * live, whatever is seen live by then.
   */
  readonly lostHouseholds = this.lostSet.asReadonly();
  /** Some membership seen live in this session is confirmed gone (lostHouseholds). */
  readonly lostAccess = computed(() => this.lostSet().size > 0);

  private connections = 0;
  private uid: string | null = null;
  /** The household the per-household listeners were opened for. */
  private followed: string | null = null;
  /** The membership (household, generation, role) the attached listeners serve. */
  private membershipKey: string | null = null;
  /** The selected household, once its membership was seen live, for telling a loss from a boot. */
  private liveHouseholdId: string | null = null;
  /**
   * Losses the account's own leave or dissolve answered (answeringLosses):
   * the notice was up when it began, and that ending has moved the view on.
   * Only ever households in lostSet.
   */
  private readonly answered = new Set<string>();
  /**
   * Households this client is ending itself, so its own deletion is not
   * reported as lost access, and a tidy leaves their entries alone. One
   * leaves the set when the ending fails, when its index entry is gone, or
   * at the last disconnect.
   */
  private readonly ending = new Set<string>();
  /**
   * Writes and reads already asked for in this session, by what they would
   * write: a refused or failed one is not tried again at every answer the
   * listeners bring.
   */
  private readonly asked = new Set<string>();
  /** The account whose profile was already looked at for a pointer from before the index. */
  private pointerCheckedFor: string | null = null;

  private indexSub: Subscription | null = null;
  private receivedSub: Subscription | null = null;
  private ownSub: Subscription | null = null;
  private householdSub: Subscription | null = null;
  private membersSub: Subscription | null = null;
  private sentSub: Subscription | null = null;

  /**
   * While a page holds a connection, the listeners follow the signed-in
   * account, so no listener opens outside a page's lifetime (ADR 0009). The
   * account is compared with the one the listeners serve rather than reset on
   * every change, so a connect() made right after sign-in is not torn down again.
   */
  constructor() {
    inject(DestroyRef).onDestroy(() => this.close());
    effect(() => {
      const uid = this.auth.userId();
      untracked(() => {
        if (this.connections === 0 || uid === this.uid) return;
        this.closeListeners();
        this.open(uid);
      });
    });

    effect(() => {
      const own = this.confirmedOwn();
      const selected = this.selectedHouseholdId();
      const others = this.liveMemberships().filter(m => m.householdId !== selected);
      this.auth.currentUser();
      if (!this.pwa.isOnline()) return;
      untracked(() => {
        if (own) this.showAsProfile(own.householdId, own.member);
        for (const membership of others) this.showAsProfileIn(membership);
      });
    });
  }

  /** Opens the listeners on the first call; each call needs its own disconnect(). */
  connect(): void {
    this.connections++;
    if (this.connections > 1) return;

    this.connected.set(true);
    this.open(this.auth.userId());
  }

  /** Closes every listener once each connect() has been matched. */
  disconnect(): void {
    if (this.connections === 0) return;
    this.connections--;
    if (this.connections === 0) this.close();
  }

  /**
   * Makes a household the one the per-household view follows, and remembers
   * it on this device. A household that is not a live membership leaves the
   * default in place until it is one.
   */
  select(householdId: string): void {
    this.preferred.set(householdId);
    const uid = this.auth.userId();
    if (uid) writeSelection(uid, householdId);
    this.followSelection();
  }

  /**
   * Selects a household a create or a join has just written. The selection
   * only moves to a household the memberships read lists, and one held
   * stale after a late failure lists nothing new until it is opened again,
   * so every read held stale is opened again here
   * (`StaleReadsService.refresh`, which does nothing with no read marked or
   * while a refresh is out). Without it the set-up stayed on screen under
   * its "created" toast and a second press formed a second household.
   */
  private selectLanded(householdId: string): void {
    this.select(householdId);
    this.staleReads.refresh();
  }

  /**
   * Forms a household owned by the caller, selects it and returns its id.
   * Refused at MAX_HOUSEHOLDS_PER_ACCOUNT live memberships.
   */
  async create(name: string): Promise<string> {
    const uid = this.requireUser();
    return this.attempt(async () => {
      const clean = this.validName(name);
      await this.refuseAtLimit(uid);
      const householdId = this.firestore.generateId('households');
      try {
        await this.firestore.runTransaction(async tx => {
          tx.set(this.ref(householdPath(householdId)), {
            name: clean,
            ownerId: uid,
            createdAt: serverTimestamp()
          });
          tx.set(this.ref(memberPath(householdId, uid)), {
            ...this.identity(uid),
            role: 'owner',
            since: serverTimestamp(),
            joinedAt: serverTimestamp()
          });
          tx.set(this.ref(indexPath(uid, householdId)), {
            since: serverTimestamp(),
            role: 'owner',
            name: clean,
            joinedAt: serverTimestamp()
          });
        });
      } catch (error) {
        if (!(await this.landedCreate(uid, householdId, error))) throw error;
      }
      this.selectLanded(householdId);
      return householdId;
    });
  }

  /**
   * Joins through the invite addressed to the caller, and selects the
   * household. The joiner cannot read the household before it belongs to it,
   * so the generation comes from the invite, copied unchanged onto the member
   * document and the index entry: the rules compare it to the microsecond.
   * Refused at MAX_HOUSEHOLDS_PER_ACCOUNT live memberships.
   *
   * Answers the household's name as the new member can now read it. The
   * invite holds a copy made when it was sent, which a rename since then
   * leaves behind; that copy is the answer only when the read fails.
   */
  async accept(householdId: string): Promise<string> {
    const uid = this.requireUser();
    return this.attempt(async () => {
      await this.refuseAtLimit(uid, householdId);
      await (await this.ledgerShare()).cleanupMembership(householdId);
      const inviteId = inviteIdOf(householdId, uid);
      const inviteRef = this.ref(invitePath(inviteId));
      const read: { invite?: HouseholdInvite } = {};
      this.ending.delete(householdId);
      try {
        await this.firestore.runTransaction(async tx => {
          const snapshot = await tx.get(inviteRef).catch((error: unknown) => {
            if (isRefused(error)) throw new HouseholdError(this.t('household.errors.inviteGone'), { cause: error });
            throw error;
          });
          if (!snapshot.exists()) throw new HouseholdError(this.t('household.errors.inviteGone'));
          const invite = snapshot.data() as HouseholdInvite;
          read.invite = invite;
          tx.set(this.ref(memberPath(householdId, uid)), {
            ...this.identity(uid),
            role: 'member',
            since: invite.householdCreatedAt,
            joinedAt: serverTimestamp(),
            inviteId
          });
          tx.delete(inviteRef);
          tx.set(this.ref(indexPath(uid, householdId)), {
            since: invite.householdCreatedAt,
            role: 'member',
            name: invite.householdName,
            joinedAt: serverTimestamp()
          });
        });
      } catch (error) {
        if (!(await this.landedJoin(uid, householdId, read.invite, error))) {
          if (!isRefused(error) || !read.invite) throw error;
          throw this.joinRefusal(read.invite, error);
        }
      }
      this.selectLanded(householdId);
      const joined = await this.firestore.getDocument<Household>(householdPath(householdId)).catch(() => null);
      return joined?.name || read.invite?.householdName || '';
    });
  }

  /** Deletes the invite addressed to the caller. */
  async decline(householdId: string): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(() => this.deleteInvite(inviteIdOf(householdId, uid)));
  }

  /** Sends an invite into the selected household from its owner, through the callable. */
  async invite(email: string): Promise<HouseholdInviteResponse> {
    const uid = this.requireUser();
    return this.attempt(async () => {
      const { householdId } = await this.ownedTarget(uid);
      return this.inviteCallable({
        householdId,
        email: email.trim(),
        locale: this.translation.currentLocale()
      });
    });
  }

  /**
   * Withdraws one of the owner's pending invites.
   *
   * This and the actions on a household below it (rename, remove,
   * purgeRemoved, leave, dissolve) take `household`, the household the
   * action was asked for, and act on that one whichever is selected by
   * then; without it, on the selected household.
   */
  async revoke(inviteId: string, household?: HouseholdTarget): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(async () => {
      await this.ownedTarget(uid, household);
      await this.deleteInvite(inviteId);
    });
  }

  async rename(name: string, household?: HouseholdTarget): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(async () => {
      const { householdId } = await this.ownedTarget(uid, household);
      const clean = this.validName(name);
      await this.firestore.runTransaction(async tx => {
        tx.update(this.ref(householdPath(householdId)), { name: clean, updatedAt: serverTimestamp() });
      });
    });
  }

  /**
   * The owner removes another member: their member document goes, then the
   * rows they shared into the household are purged
   * (LedgerShareService.purgeMember), `progress` hearing how far. A purge
   * that fails once the member is out rejects with HouseholdPurgeError, and
   * purgeRemoved finishes it; until then the household's view hides the
   * rows of anyone no longer a member. The removed member's index entry,
   * and the key on their rows, are theirs to clear (tidyEndedMemberships).
   */
  async remove(memberUid: string, household?: HouseholdTarget, progress?: LedgerShareProgress): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(async () => {
      const { householdId } = await this.ownedTarget(uid, household);
      if (memberUid === uid) throw new HouseholdError(this.t('household.errors.ownerLeaves'));
      await this.commitDeletes([memberPath(householdId, memberUid)]);
      await this.purgeMemberRows(householdId, memberUid, progress);
    });
  }

  /** The purge of a removal that rejected with HouseholdPurgeError, asked for again by the owner. */
  async purgeRemoved(memberUid: string, household?: HouseholdTarget, progress?: LedgerShareProgress): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(async () => {
      const { householdId } = await this.ownedTarget(uid, household);
      await this.purgeMemberRows(householdId, memberUid, progress);
    });
  }

  /**
   * A member leaves: its member document goes and its index entry is marked
   * ended, then the rows it shared are taken out of the household and the
   * key off them, then the entry goes. The owner cannot leave: it dissolves
   * instead. A step after the member document went that fails rejects with
   * HouseholdCleanupError: the account is out, and the next tidy finishes
   * the rest.
   */
  async leave(household?: HouseholdTarget): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(async () => {
      const { householdId, member } = await this.targetMembership(uid, household);
      if (member.role === 'owner') throw new HouseholdError(this.t('household.errors.ownerLeaves'));
      await this.answeringLosses(() => this.endingMembership(householdId, () =>
        this.endOwnMembership(uid, householdId, { member: true, household: false })));
    });
  }

  /**
   * The owner dissolves the household (dissolveHousehold). As for a leave,
   * a step after the final commit that fails rejects with
   * HouseholdCleanupError: the household is gone.
   */
  async dissolve(household?: HouseholdTarget): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(async () => {
      const { householdId, member } = await this.ownedTarget(uid, household);
      await this.answeringLosses(() => this.dissolveHousehold(uid, householdId, member.since));
    });
  }

  /**
   * Ends every index entry whose membership the server says is over: a
   * removal, a dissolve, or an ending cut off part-way. What is left of each
   * goes in the usual order, an orphaned member document of the entry's own
   * generation with it, and the rows the account shared into the household
   * before the entry. Also removes, once per account in a session, the
   * profile's householdId left from before the index. Answers whether
   * anything stale was ended.
   *
   * Each entry is judged by reads the server answers, never by the
   * listeners, which a page may not have connected and which can answer
   * from what they last heard. The listing of the entries is the exception
   * (indexEntries).
   *
   * An entry of a household this client is ending itself is left to that
   * ending while the page stays connected: a leave or a dissolve still
   * running, or one cut off after the membership ended. A tidy run beside
   * it would take the same rows out and delete the same entry under it. The
   * last disconnect clears the set, so the next visit's tidy picks up a
   * cut-off one, and it can also run beside an ending still running from an
   * earlier visit. That is harmless: cleanup re-reads the membership, and
   * the rules admit deletes of copies and entries that are already gone.
   */
  async tidyEndedMemberships(): Promise<boolean> {
    const uid = this.requireUser();
    return this.attempt(async () => {
      let tidied = false;
      for (const entry of await this.indexEntries(uid)) {
        if (this.ending.has(entry.id)) continue;
        const { state } = await this.membershipState(uid, entry);
        if (state === 'live' || this.ending.has(entry.id)) continue;
        if (await this.endEntry(uid, entry, state)) tidied = true;
      }
      return (await this.dropLeftoverPointer(uid)) || tidied;
    });
  }

  /**
   * For account deletion: every entry in the index is ended, live or not.
   * An owner dissolves, taking the household's plans and every member's
   * contributions with it; a member first deletes its own contributions to
   * the household's goals, then leaves; and what is left of an ended one is
   * cleared, the rows the account shared into each household taken out
   * before its entry goes. Then every invite addressed to or sent by the
   * account is deleted, and this device forgets the household it last
   * selected for the account. This device's ledger journal is cleared only
   * after the whole walk, so no membership the walk ends writes it again
   * behind the erasure. The index outlives the profile, so a retry
   * after a failure finds whatever is left.
   *
   * A membership that ended before the erasure through a removal, or
   * through the account's own earlier leave, leaves its contributions where
   * they are: an ex-member can list neither them nor the goals they sit
   * under. A dissolve has already taken them with the plans (the owner's
   * deletePlans, then onHouseholdDissolved for anything left).
   */
  async deleteAll(): Promise<void> {
    const uid = this.requireUser();
    await this.attempt(async () => {
      for (const entry of await this.indexEntries(uid)) {
        const { state, own } = await this.membershipState(uid, entry);
        if (state === 'live' && own?.role === 'owner') {
          await this.dissolveHousehold(uid, entry.id, own.since);
        } else {
          if (state === 'live' && own) await this.deleteOwnContributions(uid, entry.id, own.since);
          await this.endEntry(uid, entry, state);
        }
      }
      const received = await this.inviteIdsWhere('inviteeUid', uid);
      const sent = await this.inviteIdsWhere('inviterUid', uid);
      await this.deleteInvites([...received, ...sent]);
      forgetSelection(uid);
      clearLedgerDeviceState(uid);
      clearKeptDeletes(uid);
    });
  }

  private open(uid: string | null): void {
    this.uid = uid;
    if (!uid) {
      this.index.set([]);
      return;
    }

    this.preferred.set(readSelection(uid));
    this.indexSub = this.staleReads
      .hold(HELD_AS, 'memberships', () => this.firestore.subscribeToCollectionAnswers<IndexData>(indexCollectionPath(uid)))
      .subscribe({
        next: entries => this.onIndex(entries),
        error: error => this.indexListenerFailed(error)
      });
    this.receivedSub = this.firestore
      .subscribeToCollection<HouseholdInvite>(INVITES, {
        where: [{ field: 'inviteeUid', op: '==', value: uid }]
      })
      .subscribe({
        next: invites => this.receivedDocs.set([...invites].sort(newestFirst)),
        error: error => {
          this.quietly(error, 'received invites');
          this.receivedDocs.set([]);
        }
      });
  }

  /**
   * The index listener ended. A refusal once the account has gone, or an
   * abort on a client still standing, is the account signing out under it:
   * the index reads as empty, as it always has. A failed read, a refusal
   * while the account is still signed in, or any ending on a client that
   * shut down (its listeners end `aborted` or `failed-precondition`), says
   * nothing about the memberships, so the index keeps what it last
   * answered and the status reads `unavailable` until the listeners are
   * opened afresh. Either way the selected household's listeners close.
   *
   * A failed read arrives here only before the index first answered. One
   * that follows an answer is held (`StaleReadsService.hold`): the household
   * stays on show under the shell's stale line, whose Refresh opens the read
   * again (#675).
   */
  private indexListenerFailed(error: unknown): void {
    this.quietly(error, 'memberships');
    if (readFailed(error) || this.client.gone() || this.refusedWhileSignedIn(error)) {
      this.membershipsUnknown();
      return;
    }
    this.index.set([]);
    this.followSelection();
  }

  /** Nothing can say which households the account is in: `unavailable`, with the selected household's listeners closed. */
  private membershipsUnknown(): void {
    this.indexFailed.set(true);
    this.followed = null;
    this.closeMembership();
  }

  /**
   * Whether a refusal reached an account that is still signed in (#683).
   * The rules never refuse an owner their own index, so such a refusal is a
   * fault and not an answer of "no memberships". The session is asked of
   * the SDK (`AuthService.stillSignedInAs`), which a sign-out clears before
   * the signals move, and only for a refusal: nothing else needs to know.
   */
  private refusedWhileSignedIn(error: unknown): boolean {
    return isRefused(error) && this.uid !== null && this.auth.stillSignedInAs(this.uid);
  }

  private close(): void {
    this.connections = 0;
    this.closeListeners();
    this.connected.set(false);
  }

  /** Every listener and everything they told; the connection count is the caller's. */
  private closeListeners(): void {
    this.indexSub?.unsubscribe();
    this.receivedSub?.unsubscribe();
    this.indexSub = null;
    this.receivedSub = null;
    this.closeMembership();
    this.uid = null;
    this.followed = null;
    this.ending.clear();
    this.asked.clear();
    this.index.set(undefined);
    this.indexFailed.set(false);
    this.preferred.set(null);
    this.setOwnMemberDoc(undefined);
    this.receivedDocs.set([]);
    this.lostSet.set(new Set());
    this.answered.clear();
  }

  private onIndex(entries: IndexData[]): void {
    const memberships = entries.map(toMembership).sort(joinedFirst);
    const listed = new Set(memberships.map(m => m.householdId));
    for (const householdId of [...this.ending]) {
      if (!listed.has(householdId)) this.ending.delete(householdId);
    }
    this.index.set(memberships);
    this.followSelection();
    this.liftAnswered();
  }

  /**
   * Points the per-household listeners at the selected household, when it
   * changed. Nothing opens while the index read stands failed: a retry
   * opens every listener afresh.
   */
  private followSelection(): void {
    const uid = this.uid;
    if (!uid || untracked(this.indexFailed)) return;
    const householdId = untracked(this.selectedHouseholdId);
    if (householdId === this.followed) return;
    this.followed = householdId;
    this.closeMembership();
    if (!householdId) {
      this.setOwnMemberDoc(null);
      return;
    }
    this.setOwnMemberDoc(undefined);
    this.ownSub = this.staleReads
      .hold(HELD_AS, 'membership', () =>
        this.firestore.subscribeToDocumentWithMetadata<HouseholdMember>(memberPath(householdId, uid)).pipe(map(heldAnswer))
      )
      .subscribe({
        next: ({ data, fromCache, hasPendingWrites }) =>
          this.onOwnMember(uid, householdId, data, !fromCache && !hasPendingWrites),
        error: error => this.ownListenerFailed(error)
      });
  }

  /**
   * The own member listener ended with an error that was not held: a
   * refusal or an abort, which read as the membership being over. On a
   * client that shut down every listener ends that way, and the memberships
   * read, when it stands held stale after a late failure, has no listener
   * left to say so (`indexListenerFailed`), so the ending is read here as
   * that one would be: `unavailable`, never the set-up.
   */
  private ownListenerFailed(error: unknown): void {
    this.quietly(error, 'membership');
    if (this.client.gone()) {
      this.membershipsUnknown();
      return;
    }
    this.detachMembership();
    this.setOwnMemberDoc(null);
  }

  private onOwnMember(uid: string, householdId: string, data: HouseholdMember | null, confirmed: boolean): void {
    if (data) {
      if (!isStamp(data.since)) return;
      this.setOwnMemberDoc(data);
      this.liveHouseholdId = householdId;
      this.liftLosses(householdId);
      this.attachMembership(uid, householdId, data);
      if (confirmed) this.confirmedOwn.set({ householdId, member: data });
      return;
    }
    this.confirmedOwn.set(null);
    if (!confirmed) {
      if (this.ownMemberDoc() === undefined) this.setOwnMemberDoc(null, true);
      return;
    }
    const wasLive = this.liveHouseholdId === householdId;
    this.detachMembership();
    this.liveHouseholdId = null;
    this.setOwnMemberDoc(null);
    if (wasLive && !this.ending.has(householdId)) this.reportLoss(householdId);
  }

  /** What a null the local cache alone answered reads as: the wait online, `notLoaded` offline. */
  private uncachedStatus(): HouseholdStatus {
    return this.pwa.isOnline() ? 'loading' : 'notLoaded';
  }

  /** `uncached` marks a null that only the local cache answered. */
  private setOwnMemberDoc(doc: HouseholdMember | null | undefined, uncached = false): void {
    this.ownMemberDoc.set(doc);
    this.ownUncached.set(uncached);
  }

  /** `uncached` marks a null that only the local cache answered. */
  private setHouseholdDoc(doc: Household | null | undefined, uncached = false): void {
    this.householdDoc.set(doc);
    this.householdUncached.set(uncached);
  }

  private reportLoss(householdId: string): void {
    this.lostSet.update(lost => new Set(lost).add(householdId));
  }

  /**
   * The account is seen live in a household. That household's own loss is
   * over, and so is any loss whose entry the index no longer lists as live:
   * it was tidied, and the view has moved on. A loss whose entry is still
   * listed live stays until it is seen live again, or until a membership is
   * seen live after its entry is tidied.
   */
  private liftLosses(householdId: string): void {
    this.dropLosses((id, listed) => id === householdId || !listed);
  }

  /** The answered losses whose entries the index no longer lists as live. */
  private liftAnswered(): void {
    if (this.answered.size > 0) this.dropLosses((id, listed) => this.answered.has(id) && !listed);
  }

  /** Drops each loss `lifted` picks, told whether the index still lists its entry as live. */
  private dropLosses(lifted: (householdId: string, listed: boolean) => boolean): void {
    const lost = untracked(this.lostSet);
    if (lost.size === 0) return;
    const listed = new Set(untracked(this.liveMemberships).map(m => m.householdId));
    const kept = new Set([...lost].filter(id => !lifted(id, listed.has(id))));
    if (kept.size === lost.size) return;
    this.lostSet.set(kept);
    for (const id of [...this.answered]) if (!kept.has(id)) this.answered.delete(id);
  }

  /**
   * The account's own leave or dissolve, which moves the view on to another
   * household or the setup: once it has ended the membership, even with its
   * cleanup cut off (HouseholdCleanupError), the losses shown as it began
   * are answered, and each lifts once its entry is no longer listed live, so
   * the notice does not outlast the tidy there. One that failed before the
   * membership ended answers nothing. Only leave() and dissolve() run through
   * here, never endingMembership, which also runs the tidy's endings: the
   * viewer did not ask for those.
   */
  private async answeringLosses(ending: () => Promise<void>): Promise<void> {
    const shown = untracked(this.lostSet);
    try {
      await ending();
    } catch (error) {
      if (error instanceof HouseholdCleanupError) this.answer(shown);
      throw error;
    }
    this.answer(shown);
  }

  /**
   * The membership has ended. A memberships read held stale would go on
   * listing it, and the view would stay on a household the account is out
   * of, so the held reads are opened again as for `selectLanded`.
   */
  private answer(shown: ReadonlySet<string>): void {
    const lost = untracked(this.lostSet);
    for (const householdId of shown) if (lost.has(householdId)) this.answered.add(householdId);
    this.liftAnswered();
    this.staleReads.refresh();
  }

  private attachMembership(uid: string, householdId: string, member: HouseholdMember): void {
    const key = `${householdId}|${member.since.seconds}.${member.since.nanoseconds}|${member.role}`;
    if (key === this.membershipKey) return;
    this.detachMembership();
    this.membershipKey = key;

    this.householdSub = this.staleReads
      .hold(HELD_AS, 'household', () =>
        this.firestore.subscribeToDocumentWithMetadata<Household>(householdPath(householdId)).pipe(map(heldAnswer))
      )
      .subscribe({
        next: ({ data, fromCache, hasPendingWrites }) => {
          if (data) {
            this.setHouseholdDoc(data);
            this.refreshIndexName(uid, data);
            return;
          }
          if (!fromCache && !hasPendingWrites) this.setHouseholdDoc(null);
          else if (this.householdDoc() === undefined) this.setHouseholdDoc(null, true);
        },
        error: error => this.membershipListenerFailed(error, 'household')
      });
    this.membersSub = this.staleReads
      .hold(HELD_AS, 'members', () =>
        this.firestore.subscribeToCollectionAnswers<HouseholdMember>(membersPath(householdId), {
          where: [{ field: 'since', op: '==', value: member.since }]
        })
      )
      .subscribe({
        next: members => this.memberDocs.set([...members].sort(ownerThenJoined)),
        error: error => this.membershipListenerFailed(error, 'members')
      });
    if (member.role === 'owner') {
      this.sentSub = this.firestore
        .subscribeToCollection<HouseholdInvite>(INVITES, {
          where: [{ field: 'inviterUid', op: '==', value: uid }]
        })
        .subscribe({
          next: invites => this.sentDocs.set([...invites].sort(newestFirst)),
          error: error => {
            this.quietly(error, 'sent invites');
            this.sentDocs.set([]);
          }
        });
    }
  }

  /**
   * The rules refuse the household and members listeners once the
   * membership ends. The listeners close, and the same membership is not
   * asked for again; the own member document says whether access was lost.
   *
   * Any other failure says nothing about the membership, and reaches here
   * only from a listener that had not answered yet: one that had is held
   * under the stale mark and keeps what it gave (#675). The listeners
   * close, the view keeps what was last heard (`unavailable` while it had
   * heard nothing), and the next own-member emission attaches afresh.
   */
  private membershipListenerFailed(error: unknown, listener: string): void {
    this.quietly(error, listener);
    if (isRefused(error)) {
      const key = this.membershipKey;
      this.detachMembership();
      this.membershipKey = key;
      this.setHouseholdDoc(null);
      return;
    }
    this.unsubscribeMembership();
    this.membershipKey = null;
    this.membershipFailed.set(true);
  }

  private closeMembership(): void {
    this.ownSub?.unsubscribe();
    this.ownSub = null;
    this.detachMembership();
    this.liveHouseholdId = null;
    this.confirmedOwn.set(null);
  }

  private detachMembership(): void {
    this.unsubscribeMembership();
    this.membershipKey = null;
    this.membershipFailed.set(false);
    this.setHouseholdDoc(undefined);
    this.memberDocs.set(undefined);
    this.sentDocs.set([]);
  }

  private unsubscribeMembership(): void {
    this.householdSub?.unsubscribe();
    this.membersSub?.unsubscribe();
    this.sentSub?.unsubscribe();
    this.householdSub = null;
    this.membersSub = null;
    this.sentSub = null;
  }

  /** A refusal is the rules ending a membership; anything else is worth a line. */
  private quietly(error: unknown, listener: string): void {
    if (!isRefused(error)) {
      console.warn(`[HouseholdService] The ${listener} listener stopped:`, error);
    }
  }

  /**
   * Rewrites the name an index entry lists its household under when the
   * household now reads otherwise: a rename reaches each member's own
   * listing the next time that member opens the household. The name is a
   * copy for listing, so a failure is left for the next time.
   */
  private refreshIndexName(uid: string, household: Household): void {
    const listed = untracked(this.memberships).find(m => m.householdId === household.id);
    if (!listed || listed.ended || listed.name === household.name || !householdNameValid(household.name)) return;
    if (!this.pwa.isOnline() || !this.askOnce(`name|${household.id}|${household.name}`)) return;
    this.firestore
      .runTransaction(async tx => {
        tx.update(this.ref(indexPath(uid, household.id)), { name: household.name });
      })
      .catch(() => undefined);
  }

  /**
   * The owner's sent invites into this household go first: with none left,
   * nobody can join between the member sweep and the final commit. Invites
   * into another household it owns stay. The members are listed with
   * getDocsFromServer. While the page's members listener with the same query
   * is attached, the SDK answers from that listener's latest synced view
   * instead of a fresh read. That view is complete once synced, and a
   * from-cache view is refused, so a partial list is never used. The
   * household's own plans go next, once no other member is left to add one,
   * then the final commit, then the owner's own shared rows, and the index
   * entry last. The other members' copies are unreadable from the final
   * commit on. Each member document deleted here, the owner's own in the
   * final commit too, sets off onHouseholdMemberDeleted
   * (functions/src/index.ts), which deletes that member's copies of this
   * generation; the household's delete sets off onHouseholdDissolved, which
   * deletes whatever of the generation is still left under the household.
   * Both run on their own time. Each author's device also takes its own
   * copies out when it next tidies.
   *
   * A step refused because the household is already gone means a dissolve
   * got there first: this one's own final commit, sent again after its
   * answer was lost, or another tab's. What is left of the membership is
   * cleared, which the rules allow once the household is gone, and the
   * dissolve stands (ADR 0156), going on to the shared rows and the entry.
   */
  private dissolveHousehold(uid: string, householdId: string, since: Timestamp): Promise<void> {
    return this.endingMembership(householdId, async () => {
      try {
        await this.deleteInvites(await this.inviteIdsWhere('inviterUid', uid, householdId));
        const members = await this.firestore.getCollectionFromServer<HouseholdMember>(membersPath(householdId), {
          where: [{ field: 'since', op: '==', value: since }]
        });
        const others = members.map(member => member.uid).filter(memberUid => memberUid !== uid);
        for (const chunk of chunked(others, HOUSEHOLD_COMMIT_CHUNK)) {
          await this.commitDeletes(chunk.map(memberUid => memberPath(householdId, memberUid)));
        }
        await this.deletePlans(householdId, since);
        await this.markEnded(uid, householdId, { member: true, household: true });
      } catch (error) {
        if (!isRefused(error) || !(await this.householdGone(householdId))) throw error;
        await this.markEnded(uid, householdId, { member: true, household: false });
      }
      return this.closeEnded(uid, householdId);
    });
  }

  /**
   * The household's own budgets and goals, and each goal's contributions,
   * listed from the server and deleted as the owner, whose delete the rules
   * judge by one lookup (the household): LEDGER_PURGE_CHUNK per commit.
   * Each goal's contributions go before the goal, since nothing finds a
   * contribution once its goal is gone.
   */
  private async deletePlans(householdId: string, since: Timestamp): Promise<void> {
    const idsIn = async (path: string) => (await this.ofGeneration(path, since)).map(doc => doc.id);
    const paths = (await idsIn(budgetsPath(householdId))).map(id => `${budgetsPath(householdId)}/${id}`);
    for (const goalId of await idsIn(goalsPath(householdId))) {
      const contributions = contributionsPath(householdId, goalId);
      paths.push(...(await idsIn(contributions)).map(id => `${contributions}/${id}`), `${goalsPath(householdId)}/${goalId}`);
    }
    for (const chunk of chunked(paths, LEDGER_PURGE_CHUNK)) await this.commitDeletes(chunk);
  }

  /**
   * An erasure's delete of the account's own contributions to a household
   * it does not own, while the membership is still live: an ex-member can
   * list neither them nor the goals they sit under. Every goal of the
   * generation, active or not, has its contributions listed from the server
   * and kept to the account's own on the client, so the listing stays the
   * one-field query a single-field index serves. They go as their author's
   * deletes, which the rules judge by no lookup: LEDGER_PURGE_CHUNK per
   * commit. Whatever stops it stops the erasure before the membership ends,
   * so a retry finds the rest.
   */
  private async deleteOwnContributions(uid: string, householdId: string, since: Timestamp): Promise<void> {
    const paths: string[] = [];
    for (const goal of await this.ofGeneration(goalsPath(householdId), since)) {
      const contributions = contributionsPath(householdId, goal.id);
      const own = (await this.ofGeneration<{ memberUid?: unknown }>(contributions, since))
        .filter(contribution => contribution.memberUid === uid);
      paths.push(...own.map(contribution => `${contributions}/${contribution.id}`));
    }
    for (const chunk of chunked(paths, LEDGER_PURGE_CHUNK)) await this.commitDeletes(chunk);
  }

  /** The documents of one generation under a household's plans, listed from the server. */
  private ofGeneration<T extends object = object>(path: string, since: Timestamp): Promise<(T & { id: string })[]> {
    return this.firestore.getCollectionFromServer<T & { id: string }>(path, {
      where: [{ field: PLAN_GENERATION, op: '==', value: since }]
    });
  }

  /**
   * Whether the household is gone, asked of the server as the rules stand
   * now. A plain get is answered by a listener still attached to the
   * household from what it last heard, which after a refused commit can be
   * the household that commit found gone; a transaction's read always goes
   * to the server, and this one is abandoned before it commits. A get of a
   * household that is gone is refused rather than answered empty, and an
   * unanswered read proves nothing gone.
   */
  private async householdGone(householdId: string): Promise<boolean> {
    const readOnly = new Error('read only');
    let gone = false;
    try {
      await this.firestore.runTransaction(async tx => {
        gone = !(await tx.get(this.ref(householdPath(householdId)))).exists();
        throw readOnly;
      });
    } catch (error) {
      return error === readOnly ? gone : isRefused(error);
    }
    return gone;
  }

  /**
   * Runs work that ends one of this account's own memberships, so its
   * listeners hearing the member document go do not report that as lost
   * access. Work that fails before the membership ended, or answers false
   * because the membership turned out not to be its to end, leaves a later
   * loss to be reported. One that fails after it (HouseholdCleanupError)
   * ended it all the same: the household stays among those ending until its
   * entry goes (onIndex).
   */
  private async endingMembership(householdId: string, work: () => Promise<boolean | void>): Promise<void> {
    this.ending.add(householdId);
    try {
      if ((await work()) === false) this.ending.delete(householdId);
    } catch (error) {
      if (!(error instanceof HouseholdCleanupError)) this.ending.delete(householdId);
      throw error;
    }
  }

  /**
   * What is left of one entry's membership, ended in order as an ending of
   * the account's own. `state` is the server's judgement of the entry as
   * listed; answers false, having written nothing, when the entry no longer
   * reads as it did then.
   */
  private async endEntry(uid: string, entry: IndexData, state: MembershipState): Promise<boolean> {
    let ended = false;
    await this.endingMembership(entry.id, async () => {
      if (state === 'gone' && entry.endedAt !== undefined) {
        ended = await this.closeEntry(uid, entry.id);
      } else {
        ended = await this.endOwnMembership(uid, entry.id, { member: state !== 'gone', household: false }, entry);
      }
      return ended;
    });
    return ended;
  }

  /**
   * The steps that end a membership in order: marked ended with its member
   * document gone, then closeEntry (closeEnded). Answers false, having
   * written nothing, when the entry no longer reads as `judged`
   * (markEnded), and false when closeEntry finds the account a member again.
   */
  private async endOwnMembership(
    uid: string,
    householdId: string,
    parts: { member: boolean; household: boolean },
    judged?: IndexData
  ): Promise<boolean> {
    if (!(await this.markEnded(uid, householdId, parts, judged))) return false;
    return this.closeEnded(uid, householdId);
  }

  /**
   * closeEntry for a membership this run has just ended: whatever stops it
   * is a HouseholdCleanupError, since the membership is over by then and
   * the entry left for the next tidy.
   */
  private async closeEnded(uid: string, householdId: string): Promise<boolean> {
    try {
      return await this.closeEntry(uid, householdId);
    } catch (error) {
      throw new HouseholdCleanupError(this.t('household.errors.cleanup'), { cause: error });
    }
  }

  /**
   * The last steps of every ending, once the membership has ended: the rows
   * the account shared into the household are taken out and the key off
   * them (LedgerShareService.cleanupMembership), then the index entry goes.
   * The entry is how a later tidy or erasure finds the household again, so
   * it goes only once the rows are out. When the server says, just before
   * the key is stripped, that the account is a member again, the entry is
   * that membership's: it stays, and this answers false.
   */
  private async closeEntry(uid: string, householdId: string): Promise<boolean> {
    if (!(await (await this.ledgerShare()).cleanupMembership(householdId))) return false;
    await this.dropIndex(uid, householdId);
    return true;
  }

  /**
   * An owner's purge of the rows a removed member shared into the
   * household. Whatever stops it is a HouseholdPurgeError: the member is
   * already out.
   */
  private async purgeMemberRows(householdId: string, memberUid: string, progress?: LedgerShareProgress): Promise<void> {
    try {
      await (await this.ledgerShare()).purgeMember(householdId, memberUid, progress);
    } catch (error) {
      throw new HouseholdPurgeError(this.t('household.errors.purge'), { cause: error });
    }
  }

  /**
   * The code that takes a membership's shared rows out (LedgerShareService),
   * reached only by this dynamic import, so it stays out of the initial
   * bundle.
   */
  private async ledgerShare(): Promise<LedgerShareService> {
    const { LedgerShareService } = await import('./ledger-share.service');
    return this.injector.get(LedgerShareService);
  }

  /**
   * One commit: the household (for a dissolve), the caller's own member
   * document (when there is one), and the ending marked on the index entry.
   * The entry is read in the same transaction: one another tab already
   * deleted, or already marked, is left as it is, so a second ending of the
   * same membership still lands.
   *
   * `judged` is the entry as a server judgement found it, for an ending the
   * judgement decided (a tidy, an erasure). When the transaction reads the
   * entry as another join, or gone, the commit is abandoned unwritten: a
   * join of the same household since the judgement writes the entry again
   * with a fresh joinedAt beside a live member document, which this commit
   * would otherwise mark ended, or delete as an orphan; and an entry already
   * gone was ended in full by whoever deleted it. Answers whether it
   * committed.
   */
  private async markEnded(
    uid: string,
    householdId: string,
    parts: { member: boolean; household: boolean },
    judged?: IndexData
  ): Promise<boolean> {
    const entryRef = this.ref(indexPath(uid, householdId));
    const moved = new Error('entry moved');
    try {
      await this.firestore.runTransaction(async tx => {
        const snapshot = await tx.get(entryRef);
        const entry = snapshot.exists() ? (snapshot.data() as IndexData) : null;
        if (judged && !(entry && sameJoin(entry, judged))) throw moved;
        if (parts.household) tx.delete(this.ref(householdPath(householdId)));
        if (parts.member) tx.delete(this.ref(memberPath(householdId, uid)));
        if (entry && entry.endedAt === undefined) {
          tx.update(entryRef, { endedAt: serverTimestamp() });
        }
      });
    } catch (error) {
      if (error === moved) return false;
      throw error;
    }
    return true;
  }

  /** The index entry's delete, which the rules let through only once the membership is gone. */
  private dropIndex(uid: string, householdId: string): Promise<void> {
    return this.commitDeletes([indexPath(uid, householdId)]);
  }

  /**
   * What a refused join most likely ran into, worked out from the invite it
   * read. The rules refuse one for an expired invite, or a household or
   * generation that is gone, and do not say which.
   */
  private joinRefusal(invite: HouseholdInvite, cause: unknown): HouseholdError {
    if (millisOf(invite.expiresAt) <= Date.now() + EXPIRY_CLOCK_MARGIN_MS) {
      return new HouseholdError(this.t('household.errors.expired'), { cause });
    }
    return new HouseholdError(this.t('household.errors.inviteGone'), { cause });
  }

  /**
   * Whether a create answered with a refusal had in fact landed: a commit
   * sent again after its answer was lost is judged against what its first
   * delivery left, and refused. It landed when the server holds the
   * household with the caller's owner document of its generation. Read from
   * the server: nothing else can say what the refused commit found.
   */
  private async landedCreate(uid: string, householdId: string, error: unknown): Promise<boolean> {
    if (!isRefused(error)) return false;
    try {
      const createdAt = await this.liveGeneration(householdId);
      if (!createdAt) return false;
      const own = await this.firestore.getDocumentFromServer<HouseholdMember>(memberPath(householdId, uid));
      return own?.role === 'owner' && sameStamp(own.since, createdAt);
    } catch {
      return false;
    }
  }

  /**
   * Whether a join answered with a refusal, or with its invite gone, had in
   * fact landed: sent again after its answer was lost, the join reads an
   * invite its first delivery consumed; pressed twice, the second meets the
   * first's member document. It landed when the server holds the caller's
   * member document of the invite's generation, or, with no invite read,
   * of the household's live one.
   */
  private async landedJoin(
    uid: string,
    householdId: string,
    invite: HouseholdInvite | undefined,
    error: unknown
  ): Promise<boolean> {
    if (!isRefused(error) && !(error instanceof HouseholdError)) return false;
    try {
      const own = await this.firestore.getDocumentFromServer<HouseholdMember>(memberPath(householdId, uid));
      if (!own || !isStamp(own.since)) return false;
      if (invite) return sameStamp(own.since, invite.householdCreatedAt);
      return sameStamp(await this.liveGeneration(householdId), own.since);
    } catch {
      return false;
    }
  }

  /**
   * The household's generation as the server holds it, or null when the
   * caller cannot read it: only a live member may, and a get of a household
   * that is gone is refused rather than answered empty.
   */
  private async liveGeneration(householdId: string): Promise<Timestamp | null> {
    try {
      const household = await this.firestore.getDocumentFromServer<Household>(householdPath(householdId));
      return household && isStamp(household.createdAt) ? household.createdAt : null;
    } catch (error) {
      if (isRefused(error)) return null;
      throw error;
    }
  }

  /**
   * The server's word on one index entry. A member document of another
   * generation is not the entry's own: it reads as gone, and is left where
   * it is.
   */
  private async membershipState(
    uid: string,
    entry: IndexData
  ): Promise<{ state: MembershipState; own: HouseholdMember | null }> {
    const own = await this.firestore.getDocumentFromServer<HouseholdMember>(memberPath(entry.id, uid));
    if (!own || !sameStamp(own.since, entry.since)) return { state: 'gone', own: null };
    const createdAt = await this.liveGeneration(entry.id);
    return { state: sameStamp(createdAt, own.since) ? 'live' : 'orphan', own };
  }

  /**
   * Every entry in the account's index. While the page's index listener is
   * attached, the SDK answers this from that listener's last synced view
   * rather than a fresh server read; an entry that view has yet to hear of
   * is left for the next tidy, or the next erasure run.
   */
  private indexEntries(uid: string): Promise<IndexData[]> {
    return this.firestore.getCollectionFromServer<IndexData>(indexCollectionPath(uid));
  }

  /**
   * The limit on live memberships. Counted first by two aggregations on the
   * server, every index entry less those marked ended, rather than a
   * listing, which opens a listen stream on the client just to be read
   * once. Only an account the count puts at the limit pays for more: its
   * unended entries are listed and each is judged on the server as
   * tidyEndedMemberships judges it, so one whose membership ended without
   * this client (a removal, a dissolve) is not counted, and is ended on the
   * way. That ending is a tidy's, and a failure of it leaves the entry for
   * the next one without holding up the join or create. A join of a
   * household whose entry is listed unended (a rejoin) is not one more: the
   * join writes that entry again.
   */
  private async refuseAtLimit(uid: string, joining?: string): Promise<void> {
    const path = indexCollectionPath(uid);
    const [all, ended] = await Promise.all([
      this.firestore.aggregateFromServer(path, undefined, { count: true }),
      this.firestore.aggregateFromServer(path, { where: [ENDED_ENTRIES] }, { count: true })
    ]);
    let live = (all.count ?? 0) - (ended.count ?? 0);
    if (live < MAX_HOUSEHOLDS_PER_ACCOUNT) return;
    for (const entry of await this.indexEntries(uid)) {
      if (entry.endedAt !== undefined) continue;
      if (entry.id === joining) {
        live--;
        continue;
      }
      const { state } = await this.membershipState(uid, entry);
      if (state === 'live') continue;
      live--;
      await this.endEntry(uid, entry, state).catch(() => false);
    }
    if (live >= MAX_HOUSEHOLDS_PER_ACCOUNT) {
      throw new HouseholdError(this.t('household.errors.tooMany', { max: MAX_HOUSEHOLDS_PER_ACCOUNT }));
    }
  }

  /**
   * Removes the profile's householdId, the one-household pointer the index
   * replaced: the rules accept only its removal. Looked at once per account
   * in a session, read from the server, which alone says it is still there.
   */
  private async dropLeftoverPointer(uid: string): Promise<boolean> {
    if (this.pointerCheckedFor === uid) return false;
    const profile = await this.firestore.getDocumentFromServer<Record<string, unknown>>(profilePath(uid));
    const left = !!profile && 'householdId' in profile;
    if (left) {
      await this.firestore.runTransaction(async tx => {
        tx.update(this.ref(profilePath(uid)), { householdId: deleteField() });
      });
    }
    this.pointerCheckedFor = uid;
    return left;
  }

  /**
   * The ids of the invites addressed to, or sent by, the account; given a
   * household, only those into it. That one is kept on the client, so the
   * listing stays the single-field query the rules already admit. As with
   * the members a dissolve lists, the owner's sent-invites listener with
   * the same query, while attached, answers this from its latest synced
   * view.
   */
  private async inviteIdsWhere(
    field: 'inviteeUid' | 'inviterUid',
    uid: string,
    householdId?: string
  ): Promise<string[]> {
    const invites = await this.firestore.getCollectionFromServer<HouseholdInvite>(INVITES, {
      where: [{ field, op: '==', value: uid }]
    });
    return invites.filter(invite => !householdId || invite.householdId === householdId).map(invite => invite.id);
  }

  private async deleteInvites(inviteIds: string[]): Promise<void> {
    for (const chunk of chunked(inviteIds, HOUSEHOLD_COMMIT_CHUNK)) {
      try {
        await this.commitDeletes(chunk.map(invitePath));
      } catch (error) {
        if (!isRefused(error)) throw error;
        for (const inviteId of chunk) await this.deleteInvite(inviteId);
      }
    }
  }

  /**
   * Deletes one invite, treating a refusal as the invite already gone: the
   * rules read the invite to decide, so an accept or a revoke that got there
   * first leaves nothing to delete and nothing to be allowed.
   */
  private async deleteInvite(inviteId: string): Promise<void> {
    try {
      await this.commitDeletes([invitePath(inviteId)]);
    } catch (error) {
      if (!isRefused(error)) throw error;
    }
  }

  private commitDeletes(paths: string[]): Promise<void> {
    return this.firestore.runTransaction(async tx => {
      for (const path of paths) tx.delete(this.ref(path));
    });
  }

  private liveMembership(uid: string): { householdId: string; member: HouseholdMember } {
    const household = this.household();
    const member = this.ownMember();
    if (!household || !member || this.uid !== uid) {
      throw new HouseholdError(this.t('errors.generic'));
    }
    return { householdId: household.id, member };
  }

  /**
   * The caller's live membership of the household an action was asked for,
   * or of the selected one when none is named. A named household is taken
   * as shown when it is the one shown, of the generation asked for;
   * otherwise its member document is read from the server, and must be of
   * that generation. An action whose household changed under it, by a
   * switch or a loss, so never lands on another.
   */
  private async targetMembership(
    uid: string,
    household?: HouseholdTarget
  ): Promise<{ householdId: string; member: HouseholdMember }> {
    if (!household) return this.liveMembership(uid);
    const shown = this.household();
    const own = this.ownMember();
    if (shown?.id === household.id && own && this.uid === uid && sameStamp(own.since, household.createdAt)) {
      return { householdId: household.id, member: own };
    }
    const member = await this.firestore.getDocumentFromServer<HouseholdMember>(memberPath(household.id, uid));
    if (!member || !sameStamp(member.since, household.createdAt)) {
      throw new HouseholdError(this.t('household.errors.refused'));
    }
    return { householdId: household.id, member };
  }

  private async ownedTarget(
    uid: string,
    household?: HouseholdTarget
  ): Promise<{ householdId: string; member: HouseholdMember }> {
    const live = await this.targetMembership(uid, household);
    if (live.member.role !== 'owner') throw new HouseholdError(this.t('household.errors.notOwner'));
    return live;
  }

  /** Whether a write or read keyed so has yet to be asked for in this session; asking marks it. */
  private askOnce(key: string): boolean {
    if (this.asked.has(key)) return false;
    this.asked.add(key);
    return true;
  }

  /**
   * Rewrites the own member document's name and picture when the profile
   * shows the account otherwise. The rules let a member change exactly these
   * two fields of its own document. Compared as identity() writes them,
   * clipped and filtered, or a name the rules clip would be written again at
   * every answer. A failure is left alone: it is a removal or a dissolve
   * racing the write, or a lost connection. The same identity is asked for
   * once per household in a session, so a refused write is not retried at
   * every answer the listener brings.
   */
  private showAsProfile(householdId: string, stored: HouseholdMember): void {
    const uid = this.uid;
    if (!uid || stored.uid !== uid) return;
    const wanted = this.identity(uid);
    if (stored.displayName === wanted.displayName && stored.photoURL === wanted.photoURL) return;
    if (!this.askOnce(`identity|${householdId}|${wanted.displayName}|${wanted.photoURL ?? ''}`)) return;
    this.firestore
      .runTransaction(async tx => {
        tx.update(this.ref(memberPath(householdId, uid)), {
          displayName: wanted.displayName,
          photoURL: wanted.photoURL ?? deleteField()
        });
      })
      .catch(() => undefined);
  }

  /**
   * showAsProfile for a live membership other than the selected one, whose
   * member document no listener holds: read once from the server per
   * identity in a session. A document of another generation is not this
   * membership's to rewrite.
   */
  private showAsProfileIn(membership: HouseholdMembership): void {
    const uid = this.uid;
    const since = membership.since;
    if (!uid || !since) return;
    const wanted = this.identity(uid);
    if (!this.askOnce(`read|${membership.householdId}|${wanted.displayName}|${wanted.photoURL ?? ''}`)) return;
    this.firestore
      .getDocumentFromServer<HouseholdMember>(memberPath(membership.householdId, uid))
      .then(stored => {
        if (stored && this.uid === uid && sameStamp(stored.since, since)) {
          this.showAsProfile(membership.householdId, stored);
        }
      })
      .catch(() => undefined);
  }

  /**
   * How the caller appears to the other members, within the rules' limits.
   * A picture the rules would refuse is left out rather than refusing the
   * whole write.
   */
  private identity(uid: string): HouseholdMemberIdentity {
    const user = this.auth.currentUser();
    const identity: HouseholdMemberIdentity = {
      uid,
      displayName: clampText(givenName(user?.displayName), MEMBER_NAME_MAX_LENGTH)
    };
    const photo = user?.photoURL;
    if (isMemberPhotoUrl(photo)) identity.photoURL = photo;
    return identity;
  }

  private validName(name: string): string {
    if (!householdNameValid(name)) {
      throw new HouseholdError(this.t('household.errors.name', { max: HOUSEHOLD_NAME_MAX_LENGTH }));
    }
    return name.trim();
  }

  private requireUser(): string {
    const uid = this.auth.userId();
    if (!uid) throw new Error('User not authenticated');
    return uid;
  }

  /** Refuses offline before anything starts, and puts every failure into words. */
  private async attempt<T>(work: () => Promise<T>): Promise<T> {
    if (!this.pwa.isOnline()) throw new HouseholdError(this.t('household.errors.offline'));
    try {
      return await work();
    } catch (error) {
      throw this.failure(error);
    }
  }

  private failure(error: unknown): HouseholdError {
    if (error instanceof HouseholdError) return error;
    const refusal = this.refusalMessage(error);
    if (refusal) return new HouseholdError(refusal, { cause: error });
    const code = errorCode(error);
    if (!this.pwa.isOnline() || code === 'unavailable' || code === 'deadline-exceeded') {
      return new HouseholdError(this.t('household.errors.offline'), { cause: error });
    }
    return new HouseholdError(this.t('errors.generic'), { cause: error });
  }

  /**
   * The invite callable's business answers, by `details.reason`. The code
   * alone says nothing: a function that is missing, private or in the wrong
   * region answers not-found or permission-denied with no reason at all,
   * and must not read as "no account uses that address".
   */
  private refusalMessage(error: unknown): string | null {
    if (!errorCode(error)?.startsWith('functions/')) return null;
    const details = (error as FunctionsError).details;
    const reason = details !== null && typeof details === 'object'
      ? (details as { reason?: unknown }).reason
      : undefined;
    switch (reason) {
      case 'signed-out': return this.t('household.errors.signedOut');
      case 'email': return this.t('household.errors.email');
      case 'locale': return this.t('household.errors.locale');
      case 'household': return this.t('household.errors.household');
      case 'not-owner': return this.t('household.errors.notOwner');
      case 'self': return this.t('household.errors.self');
      case 'quota': return this.t('household.errors.quota');
      case 'no-account': return this.t('household.errors.noAccount');
      case 'member': return this.t('household.errors.member');
      case 'full': return this.t('household.errors.full');
      case 'too-many': return this.t('household.errors.inviteeTooMany', { max: MAX_HOUSEHOLDS_PER_ACCOUNT });
      default: return null;
    }
  }

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translation.t(key, params);
  }

  private ref(path: string) {
    return this.firestore.getDocRef(path);
  }
}
