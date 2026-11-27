import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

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
  private router = inject(Router);
  private translationService = inject(TranslationService);

  isLoading = signal(false);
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
      await this.authService.signInWithGoogle();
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
