import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LoadingSpinnerComponent } from './loading-spinner.component';
import { TranslationService } from '../../../core/services/translation.service';
import { createTranslationStub, provideNoMotion } from '../../../core/services/testing';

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
});
