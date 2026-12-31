import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LoadingSpinnerComponent } from './loading-spinner.component';
import { TranslationService } from '../../../core/services/translation.service';
import { accessibleName, createTranslationStub, provideNoMotion } from '../../../core/services/testing';

/** A button that holds the spinner alone while it is busy, its message bound, and a name of its own where given one. */
@Component({
  selector: 'app-busy-button',
  standalone: true,
  imports: [LoadingSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span id="own-words">Import a file</span>
    <span id="no-words"> </span>
    <button type="button" [attr.aria-label]="label()" [attr.aria-labelledby]="labelledBy()">
      <app-loading-spinner [inControl]="true" [message]="message()" />
    </button>
  `,
})
class BusyButtonComponent {
  readonly message = signal<string | undefined>('');
  readonly label = signal<string | null>(null);
  readonly labelledBy = signal<string | null>(null);
}

describe('LoadingSpinnerComponent', () => {
  let component: LoadingSpinnerComponent;
  let fixture: ComponentFixture<LoadingSpinnerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoadingSpinnerComponent],
      providers: [
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoadingSpinnerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('maps the small size to a compact diameter/stroke', () => {
    component.size = 'sm';
    expect(component.diameter).toBe(24);
    expect(component.strokeWidth).toBe(2);
  });

  it('maps the large size to a wide diameter/stroke', () => {
    component.size = 'lg';
    expect(component.diameter).toBe(64);
    expect(component.strokeWidth).toBe(5);
  });

  it('defaults to the medium diameter/stroke', () => {
    expect(component.diameter).toBe(40);
    expect(component.strokeWidth).toBe(4);
  });

  it("names the spinner from its own message, so the caller's copy is what a screen reader hears", () => {
    fixture.componentRef.setInput('message', 'settings.testApiKey');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('mat-spinner').getAttribute('aria-label')).toBe(
      'settings.testApiKey'
    );
  });

  it('falls back to the generic loading label when no message is given', () => {
    expect(fixture.nativeElement.querySelector('mat-spinner').getAttribute('aria-label')).toBe(
      'common.loading'
    );
  });

  it('inside a control hides its arc from assistive technology and names nothing on it, so the drawn words alone name the control', () => {
    fixture.componentRef.setInput('inControl', true);
    fixture.componentRef.setInput('size', 'sm');
    fixture.componentRef.setInput('message', 'settings.processingFile');
    fixture.detectChanges();

    const arcs = fixture.nativeElement.querySelectorAll('mat-spinner') as NodeListOf<HTMLElement>;
    expect(arcs.length).toBe(1);
    expect(arcs[0].getAttribute('aria-hidden')).toBe('true');
    expect(arcs[0].getAttribute('aria-label')).toBeNull();
    expect(arcs[0].getAttribute('tabindex')).toBeNull();
    expect(arcs[0].style.width).toBe('24px');
    expect(fixture.nativeElement.querySelector('.spinner-message').textContent.trim()).toBe('settings.processingFile');
  });

  it('outside a control leaves its arc in the accessibility tree', () => {
    expect(fixture.nativeElement.querySelector('mat-spinner').getAttribute('aria-hidden')).toBeNull();
  });

  it('takes no focus, so a control it stands in holds no second one, its name and its drawn words kept', () => {
    fixture.componentRef.setInput('message', 'settings.processingFile');
    fixture.detectChanges();

    const spinner = fixture.nativeElement.querySelector('[role="progressbar"]') as HTMLElement;
    expect(spinner.getAttribute('tabindex')).toBeNull();
    expect(spinner.getAttribute('aria-label')).toBe('settings.processingFile');
    expect(fixture.nativeElement.querySelector('.spinner-message').textContent.trim()).toBe('settings.processingFile');
  });

  describe('in a control whose bound message is empty when drawn', () => {
    let busy: ComponentFixture<BusyButtonComponent>;
    const button = (): HTMLButtonElement => busy.nativeElement.querySelector('button');
    const arc = (): HTMLElement => busy.nativeElement.querySelector('mat-spinner');

    beforeEach(() => {
      busy = TestBed.createComponent(BusyButtonComponent);
    });

    for (const [what, message] of [['empty', ''], ['missing', undefined], ['blank', '  ']] as const) {
      it(`names the arc, and by it the control, with the loading word while the message is ${what}`, () => {
        busy.componentInstance.message.set(message);
        busy.detectChanges();

        expect(arc().getAttribute('aria-hidden')).withContext('hidden').toBeNull();
        expect(arc().getAttribute('aria-label')).withContext("the arc's name").toBe('common.loading');
        expect(accessibleName(button())).withContext("the control's name").toBe('common.loading');
      });
    }

    it('hides the arc again once the message has words, which then name the control alone', () => {
      busy.detectChanges();
      busy.componentInstance.message.set('settings.processingFile');
      busy.detectChanges();

      expect(arc().getAttribute('aria-hidden')).withContext('hidden').toBe('true');
      expect(accessibleName(button())).withContext("the control's name").toBe('settings.processingFile');
    });

    for (const own of ['label', 'labelledBy'] as const) {
      it(`leaves the arc hidden where the control names itself, by ${own === 'label' ? 'its label' : 'words beside it'}`, () => {
        busy.componentInstance[own].set(own === 'label' ? 'Import a file' : 'own-words');
        busy.detectChanges();

        expect(arc().getAttribute('aria-hidden')).withContext('hidden').toBe('true');
        expect(arc().getAttribute('aria-label')).withContext("the arc's name").toBeNull();
        expect(accessibleName(button())).withContext("the control's name").toBe('Import a file');
      });
    }

    for (const [what, ids] of [['an id nothing has', 'gone'], ['words that are blank', 'no-words'], ['neither of two', 'gone no-words']] as const) {
      it(`names the arc with the loading word where the control is labelled by ${what}`, () => {
        busy.componentInstance.labelledBy.set(ids);
        busy.detectChanges();

        expect(arc().getAttribute('aria-hidden')).withContext('hidden').toBeNull();
        expect(accessibleName(button())).withContext("the control's name").toBe('common.loading');
      });
    }

    it('leaves the arc hidden where one of the ids the control is labelled by has words', () => {
      busy.componentInstance.labelledBy.set('gone own-words');
      busy.detectChanges();

      expect(arc().getAttribute('aria-hidden')).withContext('hidden').toBe('true');
      expect(accessibleName(button())).withContext("the control's name").toBe('Import a file');
    });
  });
});
