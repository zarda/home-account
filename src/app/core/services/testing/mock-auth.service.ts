/// <reference types="jasmine" />
import { Injectable, signal, computed } from '@angular/core';
import { User, UserPreferences, DEFAULT_USER_PREFERENCES } from '../../../models';
import { Timestamp } from '@angular/fire/firestore';
import { MapPreferenceKey, PreferenceFieldWrites, withPreferenceFields } from '../auth.service';

/**
 * Mock AuthService for unit testing
 */
@Injectable()
export class MockAuthService {
  /** Signals matching the real AuthService */
  currentUser = signal<User | null>(null);
  firebaseUser = signal<unknown | null>(null);
  isLoading = signal<boolean>(false);
  profileDegraded = signal<boolean>(false);

  /** True while `currentUser` holds a user, as in AuthService, so `setMockUser` signs the double in. */
  isAuthenticated = computed(() => !!this.currentUser());
  userId = computed(() => this.currentUser()?.id ?? null);

  /** Records each `signInWithGoogle` call; `clearMocks` resets it with the other five spies. */
  signInWithGoogleSpy = jasmine.createSpy('signInWithGoogle');
  signOutSpy = jasmine.createSpy('signOut');
  updateUserPreferencesSpy = jasmine.createSpy('updateUserPreferences');
  clearUserPreferencesSpy = jasmine.createSpy('clearUserPreferences');
  updatePreferenceFieldsSpy = jasmine.createSpy('updatePreferenceFields');
  updateUserProfileSpy = jasmine.createSpy('updateUserProfile');

  /**
   * AuthService.stillSignedInAs, which asks the SDK's session: this double
   * has none, so the account its signal names stands in for it. A spec that
   * moves the session apart from the signal spies on this method.
   */
  stillSignedInAs(uid: string): boolean {
    return this.userId() === uid;
  }

  /** Set a mock user for testing */
  setMockUser(user: User | null): void {
    this.currentUser.set(user);
  }

  /** Set authenticated state with default test user */
  setAuthenticated(authenticated: boolean, userId = 'test-user-123'): void {
    if (authenticated) {
      this.currentUser.set(createMockUser(userId));
    } else {
      this.currentUser.set(null);
    }
  }

  /** Empties both user signals, sets `isLoading` and `profileDegraded` back to false and resets all six spies. */
  clearMocks(): void {
    this.currentUser.set(null);
    this.firebaseUser.set(null);
    this.isLoading.set(false);
    this.profileDegraded.set(false);
    this.signInWithGoogleSpy.calls.reset();
    this.signOutSpy.calls.reset();
    this.updateUserPreferencesSpy.calls.reset();
    this.clearUserPreferencesSpy.calls.reset();
    this.updatePreferenceFieldsSpy.calls.reset();
    this.updateUserProfileSpy.calls.reset();
  }

  async signInWithGoogle(): Promise<unknown> {
    this.signInWithGoogleSpy();
    const user = createMockUser('test-user-123');
    this.currentUser.set(user);
    return { user: { uid: user.id } };
  }

  async signOut(): Promise<void> {
    this.signOutSpy();
    this.currentUser.set(null);
  }

  async updateUserPreferences(prefs: Partial<UserPreferences>): Promise<void> {
    this.updateUserPreferencesSpy(prefs);
    const user = this.currentUser();
    if (user) {
      this.currentUser.set({
        ...user,
        preferences: { ...user.preferences, ...prefs }
      });
    }
  }

  async clearUserPreferences(keys: readonly (keyof UserPreferences)[]): Promise<void> {
    this.clearUserPreferencesSpy(keys);
    const user = this.currentUser();
    if (user) {
      const preferences = { ...user.preferences } as Record<string, unknown>;
      for (const key of keys) {
        delete preferences[key];
      }
      this.currentUser.set({ ...user, preferences: preferences as unknown as UserPreferences });
    }
  }

  /**
   * The real service's rules, through its own merge: no user rejects, an empty set changes nothing.
   * The dashboard layout specs lean on it, so it must move the signal as the real write does, or a
   * spec passes on a state no real write produces.
   */
  async updatePreferenceFields<K extends MapPreferenceKey>(
    key: K,
    fields: PreferenceFieldWrites<K>
  ): Promise<void> {
    this.updatePreferenceFieldsSpy(key, fields);
    const user = this.currentUser();
    if (!user) {
      throw new Error('No authenticated user');
    }
    if (!Object.values(fields).some(write => write !== undefined)) return;
    this.currentUser.set({
      ...user,
      preferences: withPreferenceFields(user.preferences, key, fields)
    });
  }

  async updateUserProfile(data: { displayName?: string; photoURL?: string }): Promise<void> {
    this.updateUserProfileSpy(data);
    const user = this.currentUser();
    if (user) {
      this.currentUser.set({ ...user, ...data });
    }
  }
}

/**
 * Factory function to create a mock user
 *
 * An established account, not a brand-new one: `onboardingCompleted` is set so
 * that a spec mounting the authed shell does not have the first-run welcome
 * open over its assertions. The onboarding specs pass their own preferences.
 */
export function createMockUser(id = 'test-user-123', overrides: Partial<User> = {}): User {
  return {
    id,
    email: 'test@example.com',
    displayName: 'Test User',
    photoURL: 'https://example.com/photo.jpg',
    createdAt: Timestamp.now(),
    lastLoginAt: Timestamp.now(),
    preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true },
    ...overrides
  };
}
