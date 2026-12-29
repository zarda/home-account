import { Injectable, computed, inject, signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { AuthService } from './auth.service';
import { QuickAddService } from './quick-add.service';
import {
  OnboardingDialogComponent,
  OnboardingResult,
} from '../../shared/components/onboarding-dialog/onboarding-dialog.component';
import { dialogSize } from '../config/dialog.config';
import { swallowed } from '../utils/swallowed.utils';

/**
 * Decides whether this launch is a first run, and runs the welcome once.
 *
 * The interesting condition is `!profileDegraded()`. When the profile read
 * fails — an offline launch, a rules or quota error — AuthService keeps the
 * session alive on an in-memory fallback built by buildNewUserProfile():
 * DEFAULT_USER_PREFERENCES, so no `onboardingCompleted`, and a createdAt of
 * now whatever the account's real age. Onboarding read against that profile
 * would greet a two-year-old account as a stranger, and the write that
 * follows would target a document this session never read. So a degraded
 * session shows nothing at all and waits: the retry effect clears the flag
 * when the real profile arrives, and `shouldShow` — a computed, watched by an
 * effect in MainLayoutComponent — becomes true then, or stays false because
 * the real preferences already carry the flag. See ADR 0072.
 *
 * `attemptedFor` is keyed by uid rather than being a bare boolean: an account
 * switch inside one session is a different first run and re-arms, while a
 * degraded→recovered transition for a uid already welcomed does not re-open
 * the dialog.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private auth = inject(AuthService);
  private dialog = inject(MatDialog);
  private quickAdd = inject(QuickAddService);

  /** uid the welcome has already been opened for in this session. */
  private attemptedFor = signal<string | null>(null);

  private firstVisit = signal<string | null>(null);

  /**
   * The uid the first-run welcome opened for in this page load, or null. The
   * stored flag cannot say this: it is written as the welcome closes, and a
   * degraded profile lacks it whatever the account's age. So `show()` latches
   * the uid when it opens the welcome as a first run, and never for a replay
   * from About or on a degraded profile, where `shouldShow` is false. The
   * latch lasts the page load: the next one reads the stored flag and finds
   * a return.
   */
  readonly firstVisitFor = this.firstVisit.asReadonly();

  /** Whether the signed-in account is on the page load its first run opened in. */
  readonly isFirstVisit = computed(() => {
    const uid = this.auth.currentUser()?.id;
    return uid !== undefined && this.firstVisit() === uid;
  });

  /** Whether this launch should open the first-run welcome. */
  shouldShow = computed(() => {
    const user = this.auth.currentUser();
    if (!user) return false;
    if (this.auth.profileDegraded()) return false;
    if (user.preferences?.onboardingCompleted === true) return false;
    return this.attemptedFor() !== user.id;
  });

  /**
   * Opens the welcome, and hands back its dialog so the caller can see it
   * close; nothing when no one is signed in.
   */
  show(): MatDialogRef<OnboardingDialogComponent, OnboardingResult> | undefined {
    const user = this.auth.currentUser();
    if (!user) return undefined;

    const firstRun = this.shouldShow();
    this.attemptedFor.set(user.id);

    const ref = this.dialog.open(OnboardingDialogComponent, {
      ...dialogSize('roomy'),
    });
    if (firstRun) this.firstVisit.set(user.id);

    ref.afterClosed().subscribe((result?: OnboardingResult) => {
      void this.persistCompletion();

      if (result === 'add') {
        this.quickAdd.openAddTransaction();
      } else if (result === 'scan') {
        this.quickAdd.openScanReceipt();
      }
    });
    return ref;
  }

  /**
   * Records the first run as done, and swallows a failed write with no toast: the flag stays absent,
   * so the next launch offers the welcome again. That retry is the design, and a failed write is not
   * the user's problem.
   */
  private async persistCompletion(): Promise<void> {
    try {
      await this.auth.updateUserPreferences({ onboardingCompleted: true });
    } catch (error) {
      swallowed(error, 'the flag stays absent, so the next launch offers the welcome again');
    }
  }
}
