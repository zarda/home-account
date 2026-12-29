import { ChangeDetectionStrategy, Component, InjectionToken, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { introductionPath } from '../../../core/utils/landing-entry.utils';
import { environment } from '../../../../environments/environment';

/**
 * Whether this build is served beside the introduction at /welcome/. The production build on the
 * web is; a development or emulator serve has no such page, and neither has the native app, whose
 * bundle carries none of it.
 */
export const INTRODUCTION_SERVED = new InjectionToken<boolean>('INTRODUCTION_SERVED', {
  providedIn: 'root',
  factory: () => environment.production && !Capacitor.isNativePlatform(),
});


/**
 * The sign-in page. Its logo is an SVG written into the template rather than a mat-icon, so a slow
 * icon font never shows the glyph's ligature name, cut short, in the logo's place.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss'
})
export class LoginComponent {
  private authService = inject(AuthService);
  private analytics = inject(AnalyticsService);
  private router = inject(Router);
  private translationService = inject(TranslationService);

  private readonly introductionServed = inject(INTRODUCTION_SERVED);

  isLoading = signal(false);

  /**
   * Where the card's link to the introduction leads, in the reader's language, or null where no
   * introduction is served. A plain address: the page is not part of the app, so the browser loads
   * it and the router never sees the click.
   */
  protected readonly introduction = computed(() =>
    this.introductionServed ? introductionPath(this.translationService.currentLocale()) : null,
  );
  error = signal<string | null>(null);

  /**
   * How many sign-ins have failed. The error's alert is drawn anew for each one, so a screen reader
   * says it again: a try that fails before the card is drawn again, as one the pop-up blocker stops
   * does, sets the same words back, and an alert kept with its words unchanged says nothing. The
   * template keys the alert's one entry by this count through a field: keyed by the entry itself,
   * Angular warns in development each time the whole list is drawn again, which here is the point.
   */
  protected readonly failures = signal(0);

  async signInWithGoogle(): Promise<void> {
    this.isLoading.set(true);
    this.error.set(null);

    try {
      const user = await this.authService.signInWithGoogle();
      if (this.authService.takeCreatedProfile?.(user.id)) {
        this.analytics.trackSignUp();
      }
      this.router.navigate(['/dashboard']);
    } catch (err: unknown) {
      this.handleAuthError(err);
      this.failures.update(count => count + 1);
      this.isLoading.set(false);
    }
  }

  /**
   * Puts the failure into words the reader can act on. A sign-in the pop-up blocker stops fails the
   * same way on every try, so it names the blocker and asks for pop-ups to be allowed rather than
   * saying only to try again.
   */
  private handleAuthError(err: unknown): void {
    const error = err as { code?: string; message?: string };
    if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-closed-by-user') {
      this.error.set(this.translationService.t('auth.signInCancelled'));
    } else if (error.code === 'auth/popup-blocked') {
      this.error.set(this.translationService.t('auth.popupBlocked'));
    } else if (error.code === 'auth/network-request-failed') {
      this.error.set(this.translationService.t('auth.networkError'));
    } else if (error.code === 'auth/user-cancelled') {
      this.error.set(this.translationService.t('auth.signInCancelled'));
    } else {
      this.error.set(this.translationService.t('auth.signInFailed'));
    }
  }
}
