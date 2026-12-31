import { Injectable, inject, signal, computed, DestroyRef, EnvironmentInjector, runInInjectionContext, effect, untracked } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  reauthenticateWithPopup,
  reauthenticateWithCredential,
  deleteUser,
  getAdditionalUserInfo,
  User as FirebaseUser
} from '@angular/fire/auth';
import {
  Firestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteField,
  Timestamp
} from '@angular/fire/firestore';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  User,
  UserPreferences,
  LegacyProviderApiKeys,
  DEFAULT_USER_PREFERENCES
} from '../../models';
import { TranslationService, SupportedLocale, mapLocaleTag } from './translation.service';
import { ThemeService, ThemePreference } from './theme.service';
import { AccessibilityService } from './accessibility.service';
import { SecurityLogService } from './security-log.service';
import { FailedSaveWordsService } from './failed-save-words.service';
import { NotificationService } from './notification.service';
import { PwaService } from './pwa.service';
import { ClientGoneService } from './client-gone.service';
import { PAGE_RELOAD } from './page-reload';

/**
 * First-sign-in user document built from the Firebase auth profile.
 *
 * Optional profile fields are omitted rather than copied as-is: Firestore
 * rejects undefined field values, and a provider account without a profile
 * photo (photoURL null) would otherwise make the very first setDoc — and so
 * the whole sign-in — fail. Exported as a pure seam for the spec.
 *
 * `displayName` is the exception: the rules require the key on create
 * (`hasAll`), so a sign-in that names nobody stores `''` rather than leaving it
 * out. It is not given an English word: a stored word reads back as someone's
 * real name in every language, whereas `''` lets each display pick the catalog
 * word for the reader's own language (`person-name.utils`).
 *
 * `language` is passed in rather than taken from DEFAULT_USER_PREFERENCES: the
 * app has already resolved the browser's language by the time anyone signs in,
 * and creating every account in English made a first login speak English no
 * matter what the device asked for. The constant stays the resolver-neutral
 * fallback for everything else, and is spread rather than mutated.
 */
export function buildNewUserProfile(
  firebaseUser: FirebaseUser,
  language: SupportedLocale
): Omit<User, 'id'> {
  const profile: Omit<User, 'id'> = {
    email: firebaseUser.email ?? '',
    displayName: firebaseUser.displayName ?? '',
    createdAt: Timestamp.now(),
    lastLoginAt: Timestamp.now(),
    preferences: { ...DEFAULT_USER_PREFERENCES, language }
  };
  if (firebaseUser.photoURL) {
    profile.photoURL = firebaseUser.photoURL;
  }
  return profile;
}

/** One nested field's write: replace its value, or delete the field. */
export type PreferenceFieldWrite<T> = { set: T } | { delete: true };

/** The preference keys whose value is a map, so a field inside it can be written on its own. */
export type MapPreferenceKey = {
  [K in keyof UserPreferences]-?: NonNullable<UserPreferences[K]> extends readonly unknown[]
    ? never
    : NonNullable<UserPreferences[K]> extends object
      ? K
      : never;
}[keyof UserPreferences];

/** Per field of the map at `K`: a write, or nothing. */
export type PreferenceFieldWrites<K extends MapPreferenceKey> = {
  [F in keyof NonNullable<UserPreferences[K]>]?: PreferenceFieldWrite<
    NonNullable<NonNullable<UserPreferences[K]>[F]>
  >;
};

function isPlainMap(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function fieldWrites(fields: object): [string, PreferenceFieldWrite<unknown>][] {
  return (Object.entries(fields) as [string, PreferenceFieldWrite<unknown> | undefined][]).filter(
    (entry): entry is [string, PreferenceFieldWrite<unknown>] => entry[1] !== undefined
  );
}

/**
 * `preferences` with `fields` applied to the map at `key`, one level deep.
 * A value there that is not a map is replaced, since a nested write has
 * nothing to merge into. Exported so the test double applies the same rule.
 */
export function withPreferenceFields<K extends MapPreferenceKey>(
  preferences: UserPreferences,
  key: K,
  fields: PreferenceFieldWrites<K>
): UserPreferences {
  const current: unknown = preferences[key];
  const merged: Record<string, unknown> = isPlainMap(current) ? { ...current } : {};
  for (const [field, write] of fieldWrites(fields)) {
    if ('delete' in write) {
      delete merged[field];
    } else {
      merged[field] = write.set;
    }
  }
  return { ...preferences, [key]: merged };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  private firestore = inject(Firestore);
  private injector = inject(EnvironmentInjector);
  private translationService = inject(TranslationService);
  private themeService = inject(ThemeService);
  private accessibilityService = inject(AccessibilityService);
  private securityLog = inject(SecurityLogService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private pwa = inject(PwaService);
  private reloadPage = inject(PAGE_RELOAD);
  private client = inject(ClientGoneService);

  /**
   * The profile the app runs on, the stored document or an in-memory
   * fallback, and null while nobody is signed in.
   */
  currentUser = signal<User | null>(null);
  firebaseUser = signal<FirebaseUser | null>(null);
  isLoading = signal<boolean>(true);

  /**
   * True while the session is running on the in-memory fallback profile: the
   * Firebase session is valid but the profile document could not be read
   * (offline at launch, a rules error, a quota error). The retry effect
   * clears it once a re-read succeeds.
   */
  profileDegraded = signal<boolean>(false);
  private profileRetryInFlight = false;
  /**
   * Bumped only when a retry's own read is abandoned for a session that
   * replaced the one it started for, so the retry effect re-runs and gives
   * the new session its own read without waiting on a connectivity flip.
   */
  private retryArm = signal(0);

  /**
   * The uid the auth-state listener was last handed, null for a signed-out
   * state; undefined until its first delivery. A private baseline rather than
   * the firebaseUser signal, which stops moving once a reload has been asked
   * for and which specs write by hand.
   */
  private deliveredUid: string | null | undefined = undefined;
  /** Set once the page has asked to reload; it asks at most once. */
  private reloadRequested = false;
  /**
   * This page's own account changes still in flight (ownAccountChange). A
   * change the listener is handed while one is out is the page's own.
   */
  private ownChangesInFlight = 0;

  /**
   * True while a profile is loaded, a fallback one included, so it follows
   * `currentUser` rather than the Firebase session.
   */
  isAuthenticated = computed(() => !!this.currentUser());
  userId = computed(() => this.currentUser()?.id ?? null);

  constructor() {
    this.setupAuthStateListener();
    this.setupPreferencesSyncEffect();
    this.setupProfileRetryEffect();
  }

  /**
   * Sync language, theme, and accessibility preferences from database when
   * user data changes. Database is the source of truth for authenticated
   * users.
   *
   * The profile alone re-runs it. The language sync reads the language last
   * asked for; read here, it would re-run the sync when a language is chosen
   * in the page, against a profile that still holds the old one, and flip
   * the page to the old language and back once the write lands.
   */
  private setupPreferencesSyncEffect(): void {
    effect(() => {
      const user = this.currentUser();
      if (user?.preferences) {
        if (user.preferences.language) {
          const locale = user.preferences.language as SupportedLocale;
          untracked(() => this.translationService.syncFromDatabase(locale));
        }
        if (user.preferences.theme) {
          const theme = user.preferences.theme as ThemePreference;
          this.themeService.init(theme);
        }
        this.accessibilityService.init(user.preferences);
      }
    });
  }

  /**
   * Re-read a degraded profile when connectivity returns. Event-driven rather
   * than counted retries: PwaService already probes reachability, and a
   * failed re-read is harmless — the session simply stays on the fallback
   * until the next flip. A successful re-read never runs the create path
   * (setDoc only follows a successful getDoc that found nothing), so a
   * legitimate first sign-in is created and an existing profile is loaded,
   * never overwritten. `retryArm` re-runs this effect when a read was
   * abandoned for a session that replaced the one it was started for, so the
   * new session gets its own read without waiting on a connectivity flip. A
   * failed read never bumps it — a persistent failure would otherwise loop
   * this effect with nothing to stop it.
   */
  private setupProfileRetryEffect(): void {
    effect(() => {
      this.retryArm();
      const online = this.pwa.isOnline();
      const degraded = this.profileDegraded();
      const firebaseUser = this.firebaseUser();
      if (!online || !degraded || !firebaseUser || this.profileRetryInFlight) return;

      const startedFor = firebaseUser.uid;
      if (!this.stillSignedInAs(startedFor)) return;

      this.profileRetryInFlight = true;
      let abandoned = false;
      void runInInjectionContext(this.injector, () => this.getOrCreateUser(firebaseUser))
        .then(user => {
          if (!this.stillSignedInAs(startedFor)) {
            abandoned = true;
            return;
          }
          this.currentUser.set(user);
          this.profileDegraded.set(false);
        })
        .catch(error => {
          console.error('[Auth] Profile retry failed; staying on the fallback profile:', error);
        })
        .finally(() => {
          this.profileRetryInFlight = false;
          if (abandoned) this.retryArm.update(n => n + 1);
        });
    });
  }

  private setupAuthStateListener(): void {
    runInInjectionContext(this.injector, () => {
      const unsubscribe = onAuthStateChanged(this.auth, async (firebaseUser) => {
        if (this.reloadsForForeignChange(firebaseUser)) return;

        this.firebaseUser.set(firebaseUser);

        if (firebaseUser) {
          try {
            const user = await runInInjectionContext(this.injector, () =>
              this.getOrCreateUser(firebaseUser)
            );
            if (this.stillSignedInAs(firebaseUser.uid)) {
              this.currentUser.set(user);
              this.profileDegraded.set(false);
            }
          } catch (error) {
            console.error('[Auth] Profile load failed; continuing with a fallback profile:', error);
            if (this.stillSignedInAs(firebaseUser.uid)) {
              this.currentUser.set({
                id: firebaseUser.uid,
                ...buildNewUserProfile(firebaseUser, this.translationService.requestedLocale())
              });
              this.profileDegraded.set(true);
              this.notifications.error(this.failedSave.words(
                error,
                this.translationService.t('auth.profileLoadDegraded')
              ));
            }
          }
        } else {
          this.currentUser.set(null);
          this.profileDegraded.set(false);
        }

        this.isLoading.set(false);
      });

      inject(DestroyRef).onDestroy(() => unsubscribe());
    });
  }

  /**
   * Is the Firebase session still the one `uid` names?
   *
   * Asked of the SDK rather than of the `firebaseUser` signal. That signal is
   * written from the auth-state listener, which runs after the session has
   * already changed, so in the window this exists to catch it still names the
   * user who has just left — it would agree with exactly the case that must
   * be refused. `firebaseSignOut` clears `auth.currentUser` before its own
   * promise resolves, so the SDK is the only thing that knows in time.
   *
   * Compared by uid rather than by object identity, because a token refresh
   * hands the listener a fresh FirebaseUser for the same person, and that is
   * the session continuing rather than a switch away from it.
   */
  stillSignedInAs(uid: string): boolean {
    return this.auth.currentUser?.uid === uid;
  }

  /**
   * Reload the page for an account change it did not start, and say whether
   * it did (ADR 0163).
   *
   * Another tab on the origin moves the shared session straight from one
   * account to another, or signs it out or in, and the SDK hands that change
   * to this listener like any other. The per-account services reset only on
   * the signed-out edge, and the listeners a page holds itself never reset at
   * all, so the page would keep serving the account it was opened for under
   * the next one's session. A sign-out or sign-in from elsewhere leaves the
   * page where it stands too, because the guards only run on a navigation.
   * A reload rebuilds every service and listener for whoever is signed in
   * now, and lets the guards place the page.
   *
   * Nothing reloads for the page's own sign-in, sign-out or deletion (each
   * runs inside ownAccountChange), for the first state the listener is
   * handed, for the same uid arriving again, or on a device, where the token
   * is null (page-reload.ts). Compared by uid against the last delivered one,
   * so a fresh FirebaseUser for the same person is the session continuing.
   * Once the reload has been asked for, every later delivery is refused too:
   * nothing of the incoming account is written on a page about to be
   * replaced, not the signal, not a profile read, not a lastLoginAt bump.
   */
  private reloadsForForeignChange(next: FirebaseUser | null): boolean {
    if (this.reloadRequested) return true;
    const uid = next?.uid ?? null;
    const previous = this.deliveredUid;
    this.deliveredUid = uid;
    if (
      !this.reloadPage ||
      previous === undefined ||
      previous === uid ||
      this.ownChangesInFlight > 0
    ) {
      return false;
    }
    this.reloadRequested = true;
    this.reloadPage();
    return true;
  }

  /**
   * Run one of this page's own SDK calls that moves its account: a sign-in, a
   * sign-out, the account's deletion. Marked around the SDK call alone.
   *
   * Every one of those calls hands the change to the auth-state listener
   * before its own promise settles, so the marker is always up when the
   * listener asks. A sign-in or sign-out that fails never reaches the
   * listener. A deletion the SDK refuses because the session is no longer
   * valid (a disabled account, a revoked token) signs the session out first
   * and only then rejects, and that sign-out is still under the marker. The
   * marker comes down either way. A count rather than a flag, so two
   * sign-outs in flight at once (the header's and the settings page's)
   * cannot lower it for each other.
   */
  private async ownAccountChange<T>(change: () => Promise<T>): Promise<T> {
    this.ownChangesInFlight++;
    try {
      return await change();
    } finally {
      this.ownChangesInFlight--;
    }
  }

  private createdProfileFor: string | null = null;

  /**
   * The `lastLoginAt` bump on a profile that already exists is not awaited:
   * offline it settles only on reconnect, and awaiting it hung session restore
   * at launch even when the profile itself was served from the local cache.
   *
   * A client known gone refuses the read, and the write of a new profile, as
   * `FirestoreService` refuses its own (ClientGoneService.assertRunning).
   */
  private async getOrCreateUser(firebaseUser: FirebaseUser): Promise<User> {
    this.client.assertRunning();
    const userRef = doc(this.firestore, 'users', firebaseUser.uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      updateDoc(userRef, {
        lastLoginAt: Timestamp.now()
      }).catch(() => undefined);
      return { id: firebaseUser.uid, ...userSnap.data() } as User;
    }

    const newUser = buildNewUserProfile(
      firebaseUser,
      this.translationService.detectedBrowserLocale ??
        (DEFAULT_USER_PREFERENCES.language as SupportedLocale)
    );
    if (!this.stillSignedInAs(firebaseUser.uid)) {
      return { id: firebaseUser.uid, ...newUser };
    }

    this.client.assertRunning();
    await setDoc(userRef, newUser);
    this.createdProfileFor = firebaseUser.uid;
    return { id: firebaseUser.uid, ...newUser };
  }

  /**
   * Whether this page wrote the account its profile, answered true once.
   *
   * The sign-in page asks after a sign-in resolves, to report a new account.
   * The pop-up's result and the auth-state listener race to write the
   * profile, so the mark is left by whichever of them wrote it and read by
   * the one caller afterwards. It is taken as it is read: an account that
   * signs out and in again on the same page is not new the second time.
   */
  takeCreatedProfile(uid: string): boolean {
    if (this.createdProfileFor !== uid) return false;
    this.createdProfileFor = null;
    return true;
  }

  /**
   * Initiates Google sign-in.
   * Uses native sign-in on iOS/Android, popup on web.
   */
  async signInWithGoogle(): Promise<User> {
    if (Capacitor.isNativePlatform()) {
      return this.signInWithGoogleNative();
    }
    return this.signInWithGoogleWeb();
  }

  private async signInWithGoogleWeb(): Promise<User> {
    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');

    const result = await this.ownAccountChange(() => signInWithPopup(this.auth, provider));
    const user = await this.getOrCreateUser(result.user);
    this.currentUser.set(user);
    this.recordSignIn(user.id);
    return this.healLanguageFromGoogleProfile(user, getAdditionalUserInfo(result));
  }

  private async signInWithGoogleNative(): Promise<User> {
    const nativeResult = await FirebaseAuthentication.signInWithGoogle();

    const idToken = nativeResult.credential?.idToken;
    if (!idToken) {
      throw new Error('No ID token received from Google Sign-In');
    }

    const credential = GoogleAuthProvider.credential(idToken);
    const result = await this.ownAccountChange(() => signInWithCredential(this.auth, credential));

    const user = await this.getOrCreateUser(result.user);
    this.currentUser.set(user);
    this.recordSignIn(user.id);
    return this.healLanguageFromGoogleProfile(user, nativeResult.additionalUserInfo);
  }

  /**
   * Second link of the first-sign-in language chain: adopt the Google
   * account's language when the device named one we do not ship.
   *
   * A heal applied after the profile exists rather than a branch of the
   * creation path, because the popup result and the auth-state listener race
   * to create the document — whichever of them wins, this patch lands after
   * it, so the outcome does not depend on the ordering. All four conditions
   * have to hold: the account was just created, the browser detected nothing
   * (a device language we ship outranks the account's), the provider named a
   * language we have a catalog for, and it differs from what was written.
   *
   * The write goes through updateUserPreferences, so the preferences-sync
   * effect sees the new `currentUser` and switches the UI; calling
   * syncFromDatabase here as well would load the same catalog twice.
   *
   * Not awaited, like the lastLoginAt bump and recordSignIn above: this sits
   * on the sign-in critical path — LoginComponent navigates only once
   * signInWithGoogle resolves — and offline a Firestore write settles only on
   * reconnect, so awaiting it would leave a real, signed-in session on the
   * login spinner. Nothing here needs the acknowledgement: the UI switch is
   * driven by the signal write inside updateUserPreferences, not by this
   * caller, and the returned profile is the optimistic one.
   *
   * Failures are logged and swallowed: the account exists and the session is
   * real, and not adopting a language must not turn a completed sign-in into a
   * rejected one — the user can still pick the language in settings.
   */
  private async healLanguageFromGoogleProfile(
    user: User,
    additional: { isNewUser: boolean; profile?: Record<string, unknown> | null } | null
  ): Promise<User> {
    if (!additional?.isNewUser) return user;
    if (this.translationService.detectedBrowserLocale !== null) return user;

    const tag = additional.profile?.['locale'];
    if (typeof tag !== 'string') return user;

    const language = mapLocaleTag(tag);
    if (!language || language === user.preferences?.language) return user;

    void this.updateUserPreferences({ language }).catch(error =>
      console.error('[Auth] Could not adopt the Google account language:', error)
    );
    return { ...user, preferences: { ...user.preferences, language } };
  }

  /**
   * Recorded from the two interactive sign-in paths only. getOrCreateUser and
   * the auth-state listener both also run on every session restore, so logging
   * there would record an entry for each ordinary app open and double-log a
   * real sign-in.
   *
   * Not awaited: record() swallows its own errors, and while offline the write
   * sits in the persistent cache until reconnect, which would stall sign-in.
   */
  private recordSignIn(userId: string): void {
    void this.securityLog.record(userId, 'signIn');
  }

  async signOut(): Promise<void> {
    try {
      await this.ownAccountChange(() => firebaseSignOut(this.auth));
      this.currentUser.set(null);
    } catch (error) {
      console.error('Sign out error:', error);
      throw error;
    }
  }

  /**
   * Fresh proof of identity, which Firebase demands immediately before
   * credential-sensitive operations — deleteUser rejects with
   * auth/requires-recent-login without it. Callers run this BEFORE anything
   * destructive, so a failure leaves the account untouched. Reauthenticating
   * with a different Google account than the session's rejects with
   * auth/user-mismatch, again before anything is deleted.
   *
   * Not run inside ownAccountChange: a reauthentication cannot move the
   * session to another account. When the SDK finds the session itself no
   * longer valid (a disabled account, a revoked token) it ends it, and on the
   * web that sign-out reloads the page like any other it did not start —
   * still before anything is deleted, because this runs first.
   */
  async reauthenticate(): Promise<void> {
    const firebaseUser = this.auth.currentUser;
    if (!firebaseUser) throw new Error('No authenticated user');

    if (Capacitor.isNativePlatform()) {
      const nativeResult = await FirebaseAuthentication.signInWithGoogle();
      const idToken = nativeResult.credential?.idToken;
      if (!idToken) {
        throw new Error('No ID token received from Google Sign-In');
      }
      await reauthenticateWithCredential(firebaseUser, GoogleAuthProvider.credential(idToken));
      return;
    }

    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    await reauthenticateWithPopup(firebaseUser, provider);
  }

  /**
   * Delete the Firebase Auth account itself — the last step of account
   * deletion, once every Firestore document and Storage object is gone.
   * deleteUser only removes the web SDK's account and session; on native the
   * plugin session is signed out as well (the same asymmetry signOut has).
   */
  async deleteFirebaseUser(): Promise<void> {
    const firebaseUser = this.auth.currentUser;
    if (!firebaseUser) throw new Error('No authenticated user');

    await this.ownAccountChange(() => deleteUser(firebaseUser));
    if (Capacitor.isNativePlatform()) {
      await FirebaseAuthentication.signOut();
    }
    this.currentUser.set(null);
  }

  async updateUserPreferences(prefs: Partial<UserPreferences>): Promise<void> {
    const user = this.currentUser();
    if (!user) {
      throw new Error('No authenticated user');
    }

    const fieldUpdates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(prefs)) {
      fieldUpdates[`preferences.${key}`] = value;
    }
    if (Object.keys(fieldUpdates).length === 0) return;

    await this.writeAndMerge(user.id, fieldUpdates, latest => ({
      ...latest,
      preferences: { ...latest.preferences, ...prefs }
    }));
  }

  /**
   * Delete stored preference keys rather than write a value over them, so a
   * reset account picks up whatever a later build defaults it to instead of
   * freezing today's default in the document. Field-level deletes for the
   * same racing-write reason as clearStoredProviderApiKeys below; the
   * empty-list check runs before the doc reference is built so a no-op call
   * never touches Firestore.
   */
  async clearUserPreferences(keys: readonly (keyof UserPreferences)[]): Promise<void> {
    const user = this.currentUser();
    if (!user) {
      throw new Error('No authenticated user');
    }
    if (keys.length === 0) return;

    const fieldUpdates: Record<string, unknown> = {};
    for (const key of keys) {
      fieldUpdates[`preferences.${key}`] = deleteField();
    }
    await this.writeAndMerge(user.id, fieldUpdates, latest => {
      const preferences = { ...latest.preferences } as Record<string, unknown>;
      for (const key of keys) {
        delete preferences[key];
      }
      return { ...latest, preferences: preferences as unknown as UserPreferences };
    });
  }

  /**
   * Write or delete single fields of the map at `preferences.<key>`, one
   * nested path each, so a field another device changed is not sent back
   * over it. The SDK creates the map when it is absent; no rules change is
   * needed, since `preferences` stays a map. An empty set writes nothing.
   * The fields are merged into the map as it stands once the write lands, so
   * a sibling field changed meanwhile is kept.
   */
  async updatePreferenceFields<K extends MapPreferenceKey>(
    key: K,
    fields: PreferenceFieldWrites<K>
  ): Promise<void> {
    const user = this.currentUser();
    if (!user) {
      throw new Error('No authenticated user');
    }
    const writes = fieldWrites(fields);
    if (writes.length === 0) return;

    const fieldUpdates: Record<string, unknown> = {};
    for (const [field, write] of writes) {
      fieldUpdates[`preferences.${key}.${field}`] = 'delete' in write ? deleteField() : write.set;
    }
    await this.writeAndMerge(user.id, fieldUpdates, latest => ({
      ...latest,
      preferences: withPreferenceFields(latest.preferences, key, fields)
    }));
  }

  /**
   * Send a profile write, then fold it into the signal as it stands once the
   * write lands, never into the copy read before it. Another write can land
   * while this one is out (a card hidden during a theme switch), and a user
   * built from the earlier copy would drop that change from the signal until
   * a reload, though the document holds it. Nothing is folded if the session
   * ended or moved to another account meanwhile.
   */
  private async writeAndMerge(
    uid: string,
    fieldUpdates: Record<string, unknown>,
    merge: (latest: User) => User
  ): Promise<void> {
    await this.writeUserFields(uid, fieldUpdates);
    const latest = this.currentUser();
    if (latest?.id !== uid) return;
    this.currentUser.set(merge(latest));
  }

  /**
   * Every profile write, apart so the unit spec can hold it open: the
   * module-level @angular/fire calls cannot be spied on. On a client known
   * gone it refuses, so nothing is folded into the profile and the control
   * that asked is told, where the write would be answered by nobody.
   */
  private async writeUserFields(uid: string, fieldUpdates: Record<string, unknown>): Promise<void> {
    this.client.assertRunning();
    await updateDoc(doc(this.firestore, 'users', uid), fieldUpdates);
  }

  /**
   * Drop the provider API keys older builds stored on the preferences map.
   *
   * Field-level deletes rather than a whole-map rewrite, so a preference edit
   * racing in from another device is not clobbered. The signal drops them
   * too, so it matches the document: ProviderKeyService reads the legacy keys
   * from it, and would find them again on its next load.
   */
  async clearStoredProviderApiKeys(): Promise<void> {
    const user = this.currentUser();
    if (!user) {
      throw new Error('No authenticated user');
    }

    const fieldUpdates = {
      'preferences.geminiApiKey': deleteField(),
      'preferences.openaiApiKey': deleteField(),
      'preferences.claudeApiKey': deleteField()
    };
    await this.writeAndMerge(user.id, fieldUpdates, latest => {
      const preferences = { ...latest.preferences } as UserPreferences & LegacyProviderApiKeys;
      delete preferences.geminiApiKey;
      delete preferences.openaiApiKey;
      delete preferences.claudeApiKey;
      return { ...latest, preferences };
    });
  }

  async updateUserProfile(data: { displayName?: string; photoURL?: string }): Promise<void> {
    const user = this.currentUser();
    if (!user) {
      throw new Error('No authenticated user');
    }

    await this.writeAndMerge(user.id, data, latest => ({ ...latest, ...data }));
  }
}
