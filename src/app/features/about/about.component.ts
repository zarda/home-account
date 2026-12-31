import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { Subscription } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';

import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { AuthService } from '../../core/services/auth.service';
import { DateFormatService } from '../../core/services/date-format.service';
import { FeedbackService } from '../../core/services/feedback.service';
import { FailedSaveWordsService } from '../../core/services/failed-save-words.service';
import { NotificationService } from '../../core/services/notification.service';
import { OnboardingService } from '../../core/services/onboarding.service';
import { PageArrivalService } from '../../core/services/page-arrival.service';
import { PwaService } from '../../core/services/pwa.service';
import { TranslationService } from '../../core/services/translation.service';
import { sectionFromParam } from '../../core/utils/tab-query-param.utils';
import { FocusContext, focusWhenRendered } from '../../shared/utils/focus-when-rendered';
import { landOnSection } from '../../shared/utils/land-on-section';
import { FeedbackCategory, FeedbackEntry } from '../../models';
import { environment } from '../../../environments/environment';
import packageJson from '../../../../package.json';
import {
  FEEDBACK_CATEGORY_LABEL_KEYS,
  FeedbackDialogComponent,
} from './feedback-dialog/feedback-dialog.component';

/** The sections a `?section=` link can land on, which the data hub's rows name. */
export const ABOUT_SECTIONS = ['feedback'] as const;

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [
    PageHeaderComponent,
    LoadingSpinnerComponent,
    CommonModule,
    MatIconModule,
    MatButtonModule,
    MatCardModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
})
export class AboutComponent implements OnInit, OnDestroy {
  private dialog = inject(MatDialog);
  private feedbackService = inject(FeedbackService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private authService = inject(AuthService);
  private dateFormat = inject(DateFormatService);
  private translationService = inject(TranslationService);
  private onboarding = inject(OnboardingService);
  private pwa = inject(PwaService);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /**
   * The sent entry a confirmed delete takes off the list, and its row's
   * place among the rows, from the confirm until the list comes back
   * without it.
   */
  private readonly leaving = signal<{ id: string; index: number } | null>(null);

  currentYear = new Date().getFullYear();
  appVersion = packageJson.version;
  /** Derived from the dependency range so the "Built With" list can't go stale */
  angularMajorVersion = parseInt(
    packageJson.dependencies['@angular/core'].replace(/^[^\d]*/, ''),
    10
  );
  donationUrl = (environment as { donationUrlPaypal?: string }).donationUrlPaypal || '';

  /** Hide donate link on native apps (iOS/Android) - only show on web */
  showDonateSection = computed(() => !Capacitor.isNativePlatform());

  /**
   * The install offer this browser can take: the prompt it handed over
   * (Chromium), the Home Screen steps on iOS, which never hands one over, or
   * none. Firefox and desktop Safari offer neither, so they get no card.
   * The native shell is installed by definition; PwaService already reports
   * it standalone, and it is named here too because a store build must
   * never carry a web install offer.
   */
  installOffer = computed<'prompt' | 'ios' | null>(() => {
    if (Capacitor.isNativePlatform() || this.pwa.isStandalone()) return null;
    if (this.pwa.canPromptInstall()) return 'prompt';
    return this.pwa.isIOS() ? 'ios' : null;
  });

  /**
   * This page is the stored kind's door (see STORED_DATA_KINDS), so the
   * user's own sent feedback is listed here, live from the subscription.
   */
  feedbackEntries = signal<FeedbackEntry[]>([]);
  feedbackLoading = signal<boolean>(true);
  feedbackError = signal<boolean>(false);

  private feedbackSubscription?: Subscription;

  /**
   * A ?section=feedback link lands on the feedback card's Send feedback, read
   * once at arrival and left in the URL. A value the page does not list leaves
   * the page in its usual shape, with its heading focused.
   */
  constructor() {
    const section = sectionFromParam(
      inject(ActivatedRoute).snapshot.queryParamMap.get('section'),
      ABOUT_SECTIONS
    );
    if (section === 'feedback') {
      inject(PageArrivalService).claim();
      landOnSection(this.focus, '.feedback-button');
    }

    effect(() => {
      const leaving = this.leaving();
      if (!leaving || this.feedbackEntries().some(entry => entry.id === leaving.id)) return;
      untracked(() => this.focusPastDeleted(leaving.index));
    });
  }

  ngOnInit(): void {
    this.feedbackSubscription = this.feedbackService
      .watchOwn(this.authService.userId())
      .subscribe({
        next: entries => {
          this.feedbackEntries.set(entries);
          this.feedbackLoading.set(false);
        },
        error: () => {
          this.feedbackError.set(true);
          this.feedbackLoading.set(false);
        },
      });
  }

  ngOnDestroy(): void {
    this.feedbackSubscription?.unsubscribe();
  }

  /** Never rejects; a spent or refused prompt takes the card with it. */
  onInstall(): void {
    void this.pwa.promptInstall();
  }

  openFeedbackDialog(): void {
    this.dialog.open(FeedbackDialogComponent);
  }

  /**
   * Replays the first-run welcome on demand. Deliberately unconditional —
   * no `shouldShow` gate — since a user reaching for this card is asking to
   * see it again, not asking whether they are eligible for it.
   */
  onReplayWelcome(): void {
    this.onboarding.show();
  }

  /**
   * Remove one sent entry, behind the shared confirm (ADR 0056).
   *
   * The copy has to say the mailed copy is not recalled: the operator was
   * sent it on create, so this removes the stored record and nothing else,
   * and a user reaching for delete may well be trying to unsend.
   *
   * No local list surgery — `watchOwn` is live, so the row leaves on its own
   * once the document does.
   *
   * Once the delete has landed a notice says the entry went, by the day it
   * was sent, which its row shows, or with no day for an entry not yet
   * stamped; a delete that fails says so. The row is marked as leaving before
   * the delete is awaited, so focus is handed on as the row goes, whichever
   * comes first.
   */
  deleteFeedback(entry: FeedbackEntry): void {
    const data: ConfirmDialogData = {
      title: this.translationService.t('about.feedback.deleteTitle'),
      message: this.translationService.t('about.feedback.deleteMessage'),
      confirmLabel: this.translationService.t('common.delete'),
      cancelLabel: this.translationService.t('common.cancel'),
      confirmColor: 'warn',
      icon: 'delete'
    };

    this.dialog
      .open(ConfirmDialogComponent, { data })
      .afterClosed()
      .subscribe(async confirmed => {
        if (!confirmed) return;
        const index = this.feedbackEntries().findIndex(listed => listed.id === entry.id);
        this.leaving.set({ id: entry.id, index });
        try {
          await this.feedbackService.delete(entry.id);
          const date = this.feedbackSentOn(entry);
          this.notifications.success(
            date
              ? this.translationService.t('about.feedback.deleted', { date })
              : this.translationService.t('about.feedback.deletedUndated')
          );
        } catch (error) {
          this.notifications.error(this.failedSave.words(error, this.translationService.t('about.feedback.deleteFailed')));
        }
      });
  }

  /**
   * Hands focus on once a deleted entry's row has left the list: to the
   * delete of the row now in its place, else of the row before it, else to
   * the card's Send feedback, the list's note having no control of its own.
   * The confirm gives focus back to the row's own delete, which leaves with
   * the row and drops focus to the document; only then does it move, and
   * focus the reader has put anywhere else stays there.
   */
  private focusPastDeleted(index: number): void {
    this.leaving.set(null);
    const deleteOf = (place: number) => `.feedback-list > li:nth-child(${place}) .feedback-item-delete`;
    focusWhenRendered(this.focus, [deleteOf(index + 1), deleteOf(index), '.feedback-button'], {
      onlyIfDropped: true,
    });
  }

  feedbackCategoryKey(category: FeedbackCategory): string {
    return FEEDBACK_CATEGORY_LABEL_KEYS[category];
  }

  /** Empty while the local write is still queued and createdAt unstamped. */
  feedbackSentOn(entry: FeedbackEntry): string {
    return entry.createdAt ? this.dateFormat.formatDate(entry.createdAt) : '';
  }

  openDonateLink(): void {
    if (!this.donationUrl) {
      return;
    }

    window.open(this.donationUrl, '_blank');
  }
}
