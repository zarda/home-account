import { ChangeDetectionStrategy, Component, NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';

@Component({
  selector: 'app-harness-unknown-element',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-harness-no-such-element></app-harness-no-such-element>',
})
class UnknownElementComponent {}

@Component({
  selector: 'app-harness-unknown-property',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span [noSuchProperty]="true"></span>',
})
class UnknownPropertyComponent {}

describe('the test harness', () => {
  it('fails a spec that sets no expectation', () => {
    expect(jasmine.getEnv().configuration().failSpecWithNoExpectations).toBe(true);
  });

  it('fails a template that uses an element nothing imports', () => {
    TestBed.configureTestingModule({ imports: [UnknownElementComponent] });

    expect(() => TestBed.createComponent(UnknownElementComponent)).toThrowError(
      /NG0304: 'app-harness-no-such-element' is not a known element/
    );
  });

  it('fails a template that binds a property its element does not have', () => {
    TestBed.configureTestingModule({ imports: [UnknownPropertyComponent] });
    const fixture = TestBed.createComponent(UnknownPropertyComponent);

    expect(() => fixture.detectChanges()).toThrowError(
      /NG0303: Can't bind to 'noSuchProperty' since it isn't a known property of 'span'/
    );
  });

  it('runs change detection in zone.js', () => {
    const zone = TestBed.inject(NgZone);

    expect(zone).toBeInstanceOf(NgZone);
    expect(zone.run(() => NgZone.isInAngularZone())).toBeTrue();
  });
});
