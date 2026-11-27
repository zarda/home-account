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
    service.detectAvailability();
    await new Promise(resolve => setTimeout(resolve));

    expect(service.isModelAvailable()).toBeFalse();
  });

  it('says nothing to the console either way', async () => {
    const logSpy = spyOn(console, 'log');

    service.detectAvailability();
    await new Promise(resolve => setTimeout(resolve));

    expect(logSpy)
      .withContext('the plugin is absent on the web this runs on, so this is the rejected arm, an ordinary path there that says nothing')
      .not.toHaveBeenCalled();
  });
});
