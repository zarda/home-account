import { TestBed } from '@angular/core/testing';
import { AppleIntelligenceService } from './apple-intelligence.service';

describe('AppleIntelligenceService', () => {
  let service: AppleIntelligenceService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AppleIntelligenceService);
  });

  it('should report the model as unavailable before detection', () => {
    expect(service.isModelAvailable()).toBeFalse();
  });

  it('should stay unavailable when the native plugin is missing', async () => {
    // On the web platform the Capacitor plugin rejects; the rejection is handled
    service.detectAvailability();
    await new Promise(resolve => setTimeout(resolve));

    expect(service.isModelAvailable()).toBeFalse();
  });

  // Both arms of the probe used to print a line — the resolved one naming
  // the model's availability, the rejected one announcing that the plugin is
  // absent. On the web the rejection is the ordinary path, so that second
  // line fired on every boot; ADR 0123's rule took both out and no-console
  // keeps them out.
  it('says nothing to the console either way', async () => {
    const logSpy = spyOn(console, 'log');

    service.detectAvailability();
    await new Promise(resolve => setTimeout(resolve));

    expect(logSpy)
      .withContext('the plugin is absent on the web this runs on, so this is the rejected arm, an ordinary path there that says nothing')
      .not.toHaveBeenCalled();
  });
});
