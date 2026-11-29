import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';

import { SecurityLogService } from '../../../core/services/security-log.service';
import { AuthService } from '../../../core/services/auth.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { TranslationService } from '../../../core/services/translation.service';
import { SecurityEvent } from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

const PLATFORM_LABEL_KEYS: Record<string, string> = {
  ios: 'settings.platformIos',
  android: 'settings.platformAndroid',
  web: 'settings.platformWeb',
};

/** How far back formatRelativeDate still names a sign-in's day by its weekday. */
const WEEK_MS = 7 * 86_400_000;

@Component({
  selector: 'app-security-activity',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './security-activity.component.html',
  styleUrl: './security-activity.component.scss',
})
export class SecurityActivityComponent implements OnInit, OnDestroy {
  private securityLog = inject(SecurityLogService);
  private authService = inject(AuthService);
  private dateFormat = inject(DateFormatService);
  private localeFormat = inject(LocaleFormatService);
  private translation = inject(TranslationService);

  events = signal<SecurityEvent[]>([]);
  isLoading = signal<boolean>(true);
  hasError = signal<boolean>(false);

  private subscription?: Subscription;

  ngOnInit(): void {
    this.subscription = this.securityLog.watchRecent(this.authService.userId()).subscribe({
      next: events => {
        this.events.set(events);
        this.isLoading.set(false);
      },
      error: () => {
        this.hasError.set(true);
        this.isLoading.set(false);
      },
    });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  /** Relative day plus clock time, joined through a translated pattern. */
  formatWhen(event: SecurityEvent): string {
    const date = this.dateFormat.formatRelativeDate(event.occurredAt);
    const time = this.localeFormat.formatTime(event.occurredAt);
    return this.translation.t('settings.activityAt', { date, time });
  }

  /**
   * The calendar date, shown on the row beside the day it names, so no pointer
   * is needed to read it. formatRelativeDate names a day for a sign-in made
   * today or less than a week back; an older or a later one's day is already
   * a date, so it gets none, and the row does not read its date twice.
   */
  absoluteWhen(event: SecurityEvent): string | null {
    const when = event.occurredAt.toDate();
    const now = new Date();
    const age = now.getTime() - when.getTime();
    const namesADay = when.toDateString() === now.toDateString() || (age > 0 && age < WEEK_MS);
    return namesADay ? this.dateFormat.formatDate(event.occurredAt) : null;
  }

  platformLabelKey(platform: string): string {
    return PLATFORM_LABEL_KEYS[platform] ?? 'settings.platformUnknown';
  }
}
