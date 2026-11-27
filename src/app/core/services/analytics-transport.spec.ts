import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Analytics } from '@angular/fire/analytics';
import {
  NativeAnalyticsTransport,
  WebAnalyticsSdk,
  WebAnalyticsTransport,
} from './analytics-transport';

/**
 * isConfigured() stands in for a real GA4 measurement id, and checkSupported()
 * hands back a promise the spec resolves on its own schedule — the seams
 * analytics-transport.ts exposes so this file never has to touch real
 * Firebase config or wait on a real IndexedDB round trip. Same pattern as
 * AnalyticsService's createTransport() seam in its own spec.
 */
class TestWebAnalyticsTransport extends WebAnalyticsTransport {
  checkSupportedCalls = 0;
  configured = true;

  constructor(
    injector: EnvironmentInjector,
    private readonly deferredSupported: Promise<boolean>,
    sdk?: Partial<WebAnalyticsSdk>
  ) {
    super(injector, sdk);
  }

  protected override isConfigured(): boolean {
    return this.configured;
  }

  protected override checkSupported(): Promise<boolean> {
    this.checkSupportedCalls++;
    return this.deferredSupported;
  }
}

describe('WebAnalyticsTransport', () => {
  /**
   * A child of the TestBed injector, so destroying it in one case cannot reach
   * the root injector the rest of the suite uses. It provides no Analytics
   * token, so injector.get(Analytics, null) falls through to the null default
   * and the SDK is never handed a fake.
   */
  function testInjector(): EnvironmentInjector {
    return createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  }

  it('a logEvent parked on isSupported resolves quietly when the injector is destroyed', async () => {
    let resolveSupported!: (value: boolean) => void;
    const supported = new Promise<boolean>(resolve => {
      resolveSupported = resolve;
    });
    const injector = testInjector();
    const transport = new TestWebAnalyticsTransport(injector, supported);

    const enabling = expectAsync(transport.setEnabled(true))
      .withContext('called, not awaited: it runs up to the parked isSupported() before the injector goes')
      .toBeResolved();
    const logging = expectAsync(transport.logEvent('e', {})).toBeResolved();

    injector.destroy();
    resolveSupported(true);

    await enabling;
    await logging;
  });

  it('a call arriving after destroy is a no-op', async () => {
    let resolveSupported!: (value: boolean) => void;
    const supported = new Promise<boolean>(resolve => {
      resolveSupported = resolve;
    });
    resolveSupported(true);
    const injector = testInjector();
    const transport = new TestWebAnalyticsTransport(injector, supported);

    injector.destroy();

    const enabling = expectAsync(transport.setEnabled(true)).toBeResolved();
    const logging = expectAsync(transport.logEvent('e', {})).toBeResolved();
    await enabling;
    await logging;

    expect(transport.checkSupportedCalls)
      .withContext('isSupported() answers at once here, so a lost disposal check fails this count instead of hanging the case')
      .toBe(0);
  });

  it('switches off without ever resolving the token', async () => {
    const transport = new TestWebAnalyticsTransport(testInjector(), Promise.resolve(true));

    await expectAsync(transport.setEnabled(false)).toBeResolved();

    expect(transport.checkSupportedCalls).toBe(0);
  });

  it('short-circuits before the risky await when no measurement id is configured', async () => {
    const transport = new TestWebAnalyticsTransport(testInjector(), Promise.resolve(true));
    transport.configured = false;

    await transport.setEnabled(true);
    await expectAsync(transport.logEvent('e', {})).toBeResolved();

    expect(transport.checkSupportedCalls).toBe(0);
  });

  it('abandons an enable that was switched back off while isSupported was parked', async () => {
    let resolveSupported!: (value: boolean) => void;
    const supported = new Promise<boolean>(resolve => { resolveSupported = resolve; });
    const transport = new TestWebAnalyticsTransport(testInjector(), supported);

    const enabling = transport.setEnabled(true);
    await transport.setEnabled(false);
    resolveSupported(true);

    await expectAsync(enabling).toBeResolved();
  });

  it('logs a screen view through the same funnel as any other event', async () => {
    const transport = new TestWebAnalyticsTransport(testInjector(), Promise.resolve(true));
    await transport.setEnabled(true);

    await expectAsync(
      transport.logScreenView({ screenName: 'dashboard', screenClass: 'DashboardComponent' })
    ).toBeResolved();
  });

  it('stands down immediately when handed an already-destroyed injector', async () => {
    const injector = testInjector();
    injector.destroy();

    const transport = new TestWebAnalyticsTransport(injector, Promise.resolve(true));
    await expectAsync(transport.setEnabled(true)).toBeResolved();
    await expectAsync(transport.logEvent('e', {})).toBeResolved();

    expect(transport.checkSupportedCalls).toBe(0);
  });

  it('resolves to the null instance and keeps logging as a no-op when no Analytics token is provided', async () => {
    let resolveSupported!: (value: boolean) => void;
    const supported = new Promise<boolean>(resolve => {
      resolveSupported = resolve;
    });
    resolveSupported(true);
    const injector = testInjector();
    const transport = new TestWebAnalyticsTransport(injector, supported);

    await transport.setEnabled(true);

    const first = expectAsync(transport.logEvent('e', {})).toBeResolved();
    const second = expectAsync(transport.logEvent('e', {})).toBeResolved();
    await first;
    await second;

    expect(transport.checkSupportedCalls).toBe(1);
  });
});

describe('WebAnalyticsTransport page fields on the hits gtag logs by itself', () => {
  const hid = 'abc123';
  const templated = () => ({
    page_location: `${window.location.origin}/household/:hid`,
    page_title: 'HomeAccount',
  });

  let originalUrl: string;
  let sdk: {
    logEvent: jasmine.Spy;
    setAnalyticsCollectionEnabled: jasmine.Spy;
    setDefaultEventParameters: jasmine.Spy;
  };
  /**
   * setDefaultEventParameters' call count at each read of the Analytics token,
   * the read that runs provideAnalytics' factory.
   */
  let defaultsSetWhenTokenRead: number[];

  function at(path: string): void {
    history.replaceState(history.state, '', path);
  }

  function transportWithInstance(): TestWebAnalyticsTransport {
    const analytics = {} as Analytics;
    const injector = createEnvironmentInjector(
      [
        {
          provide: Analytics,
          useFactory: () => {
            defaultsSetWhenTokenRead.push(sdk.setDefaultEventParameters.calls.count());
            return analytics;
          },
        },
      ],
      TestBed.inject(EnvironmentInjector)
    );
    return new TestWebAnalyticsTransport(injector, Promise.resolve(true), sdk);
  }

  beforeEach(() => {
    originalUrl = window.location.pathname + window.location.search + window.location.hash;
    defaultsSetWhenTokenRead = [];
    sdk = {
      logEvent: jasmine.createSpy('logEvent'),
      setAnalyticsCollectionEnabled: jasmine.createSpy('setAnalyticsCollectionEnabled'),
      setDefaultEventParameters: jasmine.createSpy('setDefaultEventParameters'),
    };
  });

  afterEach(() => {
    at(originalUrl);
  });

  it('sets the templated page fields before a screen_view on a household page is logged', async () => {
    const transport = transportWithInstance();
    await transport.setEnabled(true);
    at(`/household/${hid}`);
    sdk.setDefaultEventParameters.calls.reset();

    await transport.logScreenView({
      screenName: 'household/:hid',
      screenClass: 'HouseholdComponent',
    });

    expect(sdk.setDefaultEventParameters).toHaveBeenCalledOnceWith(templated());
    expect(sdk.setDefaultEventParameters).toHaveBeenCalledBefore(sdk.logEvent);
    expect(sdk.logEvent).toHaveBeenCalledOnceWith(
      jasmine.anything(),
      'screen_view',
      jasmine.objectContaining(templated())
    );
    const everySent = JSON.stringify([
      sdk.setDefaultEventParameters.calls.allArgs(),
      sdk.logEvent.calls.allArgs(),
    ]);
    expect(everySent).not.toContain(hid);
  });

  it('sets the templated page fields before the Analytics token is first read, so init carries them', async () => {
    at(`/household/${hid}`);
    const transport = transportWithInstance();

    await transport.setEnabled(true);

    expect(defaultsSetWhenTokenRead).toEqual([1]);
    expect(sdk.setDefaultEventParameters).toHaveBeenCalledOnceWith(templated());
  });

  it('never sets defaults on a transport that was never switched on', async () => {
    at(`/household/${hid}`);
    const transport = transportWithInstance();

    await transport.setEnabled(false);
    await transport.logScreenView({ screenName: 'household/:hid', screenClass: 'HouseholdComponent' });
    await transport.logEvent('e', {});

    expect(sdk.setDefaultEventParameters).not.toHaveBeenCalled();
    expect(defaultsSetWhenTokenRead).toEqual([]);
  });

  it('stops setting defaults once switched back off', async () => {
    const transport = transportWithInstance();
    await transport.setEnabled(true);
    await transport.setEnabled(false);
    sdk.setDefaultEventParameters.calls.reset();
    at(`/household/${hid}`);

    await transport.logScreenView({ screenName: 'household/:hid', screenClass: 'HouseholdComponent' });

    expect(sdk.setDefaultEventParameters).not.toHaveBeenCalled();
    expect(sdk.logEvent).not.toHaveBeenCalled();
  });
});

describe('NativeAnalyticsTransport', () => {
  /**
   * Mimics registerPlugin()'s real Proxy: a known method name answers with
   * the spy, and every other property name — including 'then' — answers
   * with a function that rejects UNIMPLEMENTED, exactly like a plugin method
   * Capacitor never registered. Returning undefined for 'then' here would
   * hide the defect this suite exists to catch.
   */
  function fakeNativePlugin(spy: jasmine.Spy): unknown {
    return new Proxy(
      {},
      {
        get: (_target, prop) =>
          prop === 'setEnabled' || prop === 'logEvent' || prop === 'setCurrentScreen'
            ? spy
            : () =>
                Promise.reject(
                  Object.assign(
                    new Error(`"FirebaseAnalytics.${String(prop)}()" is not implemented on ios`),
                    { code: 'UNIMPLEMENTED' }
                  )
                ),
      }
    );
  }

  function timeout(ms: number): Promise<'hung'> {
    return new Promise(resolve => setTimeout(() => resolve('hung'), ms));
  }

  let nativeCall: jasmine.Spy;
  let loadModule: jasmine.Spy;
  let transport: NativeAnalyticsTransport;

  beforeEach(() => {
    nativeCall = jasmine.createSpy('nativeCall').and.resolveTo(undefined);
    loadModule = jasmine
      .createSpy('loadModule')
      .and.resolveTo({ FirebaseAnalytics: fakeNativePlugin(nativeCall) });
    transport = new NativeAnalyticsTransport(loadModule);
  });

  it('resolves setEnabled instead of hanging on the plugin proxy adopting as a thenable', async () => {
    const race = await Promise.race([
      transport.setEnabled(true).then(() => 'resolved' as const),
      timeout(200),
    ]);

    expect(race).toBe('resolved');
    expect(nativeCall).toHaveBeenCalledWith({ enabled: true });
  });

  it('forwards logEvent once enabled', async () => {
    await transport.setEnabled(true);
    nativeCall.calls.reset();

    await transport.logEvent('purchase_added', { amount: 5 });

    expect(nativeCall).toHaveBeenCalledWith({ name: 'purchase_added', params: { amount: 5 } });
  });

  it('forwards logScreenView', async () => {
    await transport.setEnabled(true);
    nativeCall.calls.reset();

    await transport.logScreenView({ screenName: 'dashboard', screenClass: 'DashboardComponent' });

    expect(nativeCall).toHaveBeenCalledWith({
      screenName: 'dashboard',
      screenClassOverride: 'DashboardComponent',
    });
  });

  it('does not re-push a value the plugin already carries', async () => {
    await transport.setEnabled(true);
    nativeCall.calls.reset();

    await transport.setEnabled(true);

    expect(nativeCall).not.toHaveBeenCalled();
  });

  it('pushes a change of mind through to the plugin', async () => {
    await transport.setEnabled(true);
    nativeCall.calls.reset();

    await transport.setEnabled(false);

    expect(nativeCall).toHaveBeenCalledWith({ enabled: false });
  });

  it('drops an event and a screen view while disabled, without loading the plugin', async () => {
    await transport.logEvent('purchase_added', { amount: 5 });
    await transport.logScreenView({ screenName: 'dashboard', screenClass: 'DashboardComponent' });

    expect(nativeCall).not.toHaveBeenCalled();
    expect(loadModule).not.toHaveBeenCalled();
  });

  it('imports the module once across calls', async () => {
    await transport.setEnabled(true);
    await transport.logEvent('e', {});
    await transport.logScreenView({ screenName: 's', screenClass: 'c' });

    expect(loadModule).toHaveBeenCalledTimes(1);
  });
});
