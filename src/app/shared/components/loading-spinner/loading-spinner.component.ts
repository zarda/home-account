import { ChangeDetectionStrategy, Component, ElementRef, Input, inject } from '@angular/core';

import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
  selector: 'app-loading-spinner',
  standalone: true,
  imports: [MatProgressSpinnerModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex flex-col items-center justify-center"
      [class.py-8]="size === 'md'"
      [class.py-4]="size === 'sm'"
      [class.py-16]="size === 'lg'"
    >
      @if (arcHidden) {
        <mat-spinner
          [diameter]="diameter"
          [strokeWidth]="strokeWidth"
          [attr.tabindex]="null"
          aria-hidden="true"
        ></mat-spinner>
      } @else {
        <mat-spinner
          [diameter]="diameter"
          [strokeWidth]="strokeWidth"
          [attr.tabindex]="null"
          [attr.aria-label]="message?.trim() || ('common.loading' | translate)"
        ></mat-spinner>
      }
      @if (message) {
        <p class="mt-4 text-sm spinner-message">{{ message }}</p>
      }
    </div>
  `,
  styles: [
    `
      .spinner-message {
        color: var(--text-muted);
      }
    `,
  ],
})
export class LoadingSpinnerComponent {
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  @Input() message?: string;
  /**
   * Set where the spinner stands inside a button, a link or a `role="button"`,
   * whose name takes what it holds: the arc is then hidden from assistive
   * technology and the drawn `message` alone names the control, once. Give it
   * with a `message`: while that is empty the arc stands in for it
   * (`arcHidden`), and says only that something is loading.
   */
  @Input() inControl = false;

  /**
   * Whether the arc is hidden from assistive technology: inside a control
   * whose words are drawn beside it. A bound message that is empty when drawn
   * draws none, and a hidden arc would leave the control with no name, so the
   * arc keeps the loading word, unless the control names itself, by a label or
   * by words elsewhere, which leaves nothing for the arc to say.
   * An `aria-labelledby` names it only where an element it lists is on the
   * page and holds words.
   */
  get arcHidden(): boolean {
    return this.inControl && (!!this.message?.trim() || this.controlNamesItself());
  }

  private controlNamesItself(): boolean {
    const control = this.host.closest('button, a, [role="button"]');
    if (!control) return false;
    if (control.getAttribute('aria-label')?.trim()) return true;
    const ids = (control.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
    return ids.some(id => !!control.ownerDocument.getElementById(id)?.textContent?.trim());
  }

  get diameter(): number {
    switch (this.size) {
      case 'sm':
        return 24;
      case 'lg':
        return 64;
      default:
        return 40;
    }
  }

  get strokeWidth(): number {
    switch (this.size) {
      case 'sm':
        return 2;
      case 'lg':
        return 5;
      default:
        return 4;
    }
  }
}
