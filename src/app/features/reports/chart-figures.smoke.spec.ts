/**
 * A chart's tooltip against its table, on the Reports page through the real
 * route configuration and the Firestore emulator (#673), for an account whose
 * base currency is the yen: the line Chart.js's own tooltip holds for a drawn
 * point reads the series' name and then the very figure the table's cell for
 * that point prints, on Spending Analysis and on Forecast, and on Monthly
 * Comparison the figure Monthly Details prints for the bar's month. The yen
 * has no decimal places, which is where a tooltip that formatted for itself
 * parted from its table.
 *
 * The tooltip is asked of the chart the page drew (`Chart.getChart`), made
 * active on the point as a pointer over it makes it, and its body read, so
 * the label callback runs with the context the chart gives it. Nothing is
 * read off the canvas's pixels.
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { Chart } from 'chart.js';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, collection, addDoc, Firestore, Timestamp } from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from '../../app.routes';
import { provideAppCharts } from '../../core/config/chart.config';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppDialogs } from '../../core/config/dialog.config';
import { AuthService } from '../../core/services/auth.service';
import { MockAuthService, createMockUser, keepTheThemeWhereFound, provideNoMotion } from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';
import { DEFAULT_USER_PREFERENCES } from '../../models';

silenceFirebaseWarnings();
stripProviderKeys();

describe("a chart's tooltip against its table, for a yen account (emulator smoke test)", () => {
  keepTheThemeWhereFound();

  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const DAY_MS = 24 * 60 * 60 * 1000;

  let caseApp: FirebaseApp | undefined;
  let harness: RouterTestingHarness | undefined;

  async function waitFor(label: string, predicate: () => boolean, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      harness?.detectChanges();
      if (predicate()) return;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /** One point of a drawn chart: the tooltip's lines for it, and what the table prints for it. */
  interface PointRead {
    series: string;
    tooltip: string[];
    cell: string;
    axisLabel: string;
    rowHeader: string;
  }

  /**
   * For each money series of the chart drawn under `host`, the last point
   * that holds a figure other than zero: what the chart's own tooltip says
   * for it, and its cell in the table under the chart, opened as a reader
   * opens it. A series on the percentage axis is not a money figure and is
   * left out.
   */
  async function readPoints(page: HTMLElement, host: string): Promise<PointRead[]> {
    const canvas = (): HTMLCanvasElement | null => page.querySelector<HTMLCanvasElement>(`${host} .chart-container canvas`);
    const drawn = (): Chart | undefined => {
      const found = canvas();
      return found ? Chart.getChart(found) : undefined;
    };
    await waitFor(`${host}: its chart, drawn with points`, () =>
      (drawn()?.data.datasets ?? []).some(dataset => dataset.data.some(value => typeof value === 'number' && value !== 0))
    );
    const holder = canvas()!.closest('.chart-container')!.parentElement!;
    holder.querySelector<HTMLButtonElement>('button.chart-data-table-toggle')!.click();
    await waitFor(`${host}: its table, opened`, () => !!holder.querySelector('table.chart-data-table tbody tr'));
    await waitFor(`${host}: an element for every point of its chart`, () => {
      const now = drawn();
      return !!now && now.data.datasets.every((dataset, at) => now.getDatasetMeta(at).data.length === dataset.data.length);
    });
    const chart = drawn()!;
    const rows = Array.from(holder.querySelectorAll('table.chart-data-table tbody tr'));

    const points: PointRead[] = [];
    chart.data.datasets.forEach((dataset, datasetIndex) => {
      if ((dataset as { yAxisID?: string }).yAxisID === 'y1') return;
      const index = dataset.data.reduce<number>(
        (last, value, at) => (typeof value === 'number' && Number.isFinite(value) && value !== 0 ? at : last),
        -1
      );
      if (index < 0) return;
      const element = chart.getDatasetMeta(datasetIndex).data[index].getProps(['x', 'y'], true);
      chart.tooltip!.setActiveElements([{ datasetIndex, index }], { x: element['x'], y: element['y'] });
      points.push({
        series: dataset.label ?? '',
        tooltip: chart.tooltip!.body.flatMap(item => item.lines),
        cell: rows[index]?.querySelectorAll('td')[datasetIndex]?.textContent?.trim() ?? 'no cell',
        axisLabel: String(chart.data.labels?.[index]),
        rowHeader: rows[index]?.querySelector('th')?.textContent?.trim() ?? 'no row'
      });
      chart.tooltip!.setActiveElements([], { x: 0, y: 0 });
    });
    return points;
  }

  beforeAll(() => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );
  });

  afterAll(() => {
    localStorage.removeItem(RATES_CACHE_KEY);
  });

  afterEach(async () => {
    const app = caseApp;
    const page = harness;
    caseApp = undefined;
    harness = undefined;
    try {
      if (page) {
        page.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    } finally {
      if (app) await deleteApp(app).catch(() => undefined);
      await new Promise(resolve => setTimeout(resolve));
    }
  }, 20000);

  /**
   * Signs a new account in whose base currency is the yen, with two expenses
   * and an income today and a bill due in three days, and stands the app's
   * routes up for it.
   */
  async function yenAccountOnReports(): Promise<RouterTestingHarness> {
    const app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `chart-figures-smoke-${Date.now()}`
    );
    caseApp = app;
    const auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    const uid = (await signInAnonymously(auth)).user.uid;

    const stamp = Timestamp.now();
    for (const [type, categoryId, amount] of [['expense', 'food', 4584], ['expense', 'transport', 1260], ['income', 'salary', 251200]] as const) {
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type,
        categoryId,
        date: stamp,
        createdAt: stamp,
        updatedAt: stamp,
        isRecurring: false,
        amount,
        currency: 'JPY',
        amountInBaseCurrency: amount,
        exchangeRate: 1,
        description: `Chart figures ${categoryId}`
      });
    }
    const due = Timestamp.fromDate(new Date(Date.now() + 3 * DAY_MS));
    await addDoc(collection(firestore, `users/${uid}/recurring`), {
      userId: uid,
      name: 'Chart figures rent',
      type: 'expense',
      amount: 88300,
      currency: 'JPY',
      categoryId: 'food',
      description: 'Chart figures rent',
      frequency: { type: 'monthly', interval: 1 },
      startDate: due,
      nextOccurrence: due,
      isActive: true,
      createdAt: stamp,
      updatedAt: stamp
    });

    const mockAuth = new MockAuthService();
    mockAuth.setMockUser(createMockUser(uid, {
      preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true, baseCurrency: 'JPY' }
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        provideAppCharts(),
        provideAppDialogs(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });

    harness = await RouterTestingHarness.create();
    return harness;
  }

  /**
   * Monthly Comparison's two bars of the last month that holds a figure:
   * what the chart's own tooltip says for each, and the figure Monthly
   * Details prints in that month's income and expense cells, read without
   * the change mark a cell may carry after it.
   */
  async function readMonthlyBars(page: HTMLElement): Promise<PointRead[]> {
    const host = 'app-monthly-comparison';
    const drawn = (): Chart | undefined => {
      const found = page.querySelector<HTMLCanvasElement>(`${host} .chart-container canvas`);
      return found ? Chart.getChart(found) : undefined;
    };
    await waitFor(`${host}: its chart, drawn with bars`, () =>
      (drawn()?.data.datasets ?? []).some(dataset => dataset.data.some(value => typeof value === 'number' && value !== 0))
    );
    await waitFor(`${host}: a row of Monthly Details for every month of its chart`, () => {
      const now = drawn();
      return !!now
        && page.querySelectorAll(`${host} table.monthly-table tr.mat-mdc-row`).length === (now.data.labels ?? []).length
        && now.data.datasets.every((dataset, at) => now.getDatasetMeta(at).data.length === dataset.data.length);
    });
    const chart = drawn()!;
    const rows = Array.from(page.querySelectorAll(`${host} table.monthly-table tr.mat-mdc-row`));
    const figureOf = (cell: Element | null | undefined): string =>
      Array.from(cell?.childNodes ?? [])
        .filter(node => node.nodeType === Node.TEXT_NODE)
        .map(node => node.textContent?.trim() ?? '')
        .join('') || 'no cell';

    const points: PointRead[] = [];
    for (const [datasetIndex, cellClass] of [[0, 'income-cell'], [1, 'expense-cell']] as const) {
      const dataset = chart.data.datasets[datasetIndex];
      const index = dataset.data.reduce<number>(
        (last, value, at) => (typeof value === 'number' && Number.isFinite(value) && value !== 0 ? at : last),
        -1
      );
      if (index < 0) continue;
      const element = chart.getDatasetMeta(datasetIndex).data[index].getProps(['x', 'y'], true);
      chart.tooltip!.setActiveElements([{ datasetIndex, index }], { x: element['x'], y: element['y'] });
      points.push({
        series: dataset.label ?? '',
        tooltip: chart.tooltip!.body.flatMap(item => item.lines),
        cell: figureOf(rows[index]?.querySelector(`td.${cellClass}`)),
        axisLabel: String(chart.data.labels?.[index]),
        rowHeader: rows[index]?.querySelector('td')?.textContent?.trim() ?? 'no row'
      });
      chart.tooltip!.setActiveElements([], { x: 0, y: 0 });
    }
    return points;
  }

  it(
    "prints in the chart's own tooltip, behind the series' name, the figure the table's cell prints for the same point, on Spending Analysis and on Forecast",
    async () => {
      const page = await yenAccountOnReports();
      for (const { name, url, host } of [
        { name: 'Spending Analysis', url: '/reports?tab=analysis', host: 'app-spending-analysis' },
        { name: 'Forecast', url: '/reports?tab=forecast', host: 'app-forecast' }
      ]) {
        await page.navigateByUrl(url);
        const points = await readPoints(page.routeNativeElement!, host);

        expect(points.length).withContext(`${name}: money series with a drawn point, read`).toBe(2);
        for (const point of points) {
          expect(point.rowHeader).withContext(`${name}, ${point.series}: the table row beside the point's axis label`).toBe(point.axisLabel);
          expect(point.cell)
            .withContext(`${name}, ${point.series}: the table's cell, a yen figure with no decimal places`)
            .toMatch(/^-?[¥￥][\d,]+$/);
          expect(point.tooltip)
            .withContext(`${name}, ${point.series}: the tooltip's lines for the point`)
            .toEqual([`${point.series}: ${point.cell}`]);
        }
      }
    },
    60000
  );

  it(
    "prints in Monthly Comparison's tooltip, behind the series' name, the figure Monthly Details prints for the same month, with no decimal places in yen",
    async () => {
      const page = await yenAccountOnReports();
      await page.navigateByUrl('/reports?tab=monthly');
      const points = await readMonthlyBars(page.routeNativeElement!);

      expect(points.map(point => point.series.length > 0)).withContext('the income bar and the expense bar, read').toEqual([true, true]);
      for (const point of points) {
        expect(point.rowHeader).withContext(`${point.series}: the Monthly Details row beside the bar's axis label`).toBe(point.axisLabel);
        expect(point.cell)
          .withContext(`${point.series}: the cell, a yen figure with no decimal places`)
          .toMatch(/^[¥￥][\d,]+$/);
        expect(point.tooltip)
          .withContext(`${point.series}: the tooltip's lines for the bar`)
          .toEqual([`${point.series}: ${point.cell}`]);
      }
    },
    60000
  );
});
