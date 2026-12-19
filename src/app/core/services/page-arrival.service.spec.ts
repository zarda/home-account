import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  inject,
  signal
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogState } from '@angular/material/dialog';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet, Routes, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject } from 'rxjs';

import { AnnouncerService } from './announcer.service';
import { provideAppRouting } from './app-title.strategy';
import { PageArrivalService } from './page-arrival.service';
import { type SupportedLocale, TranslationService } from './translation.service';
import { catalogTranslator, createTranslationStub } from './testing';
import { focusWhenRendered } from '../../shared/utils/focus-when-rendered';

@Component({
  selector: 'app-arrival-shell',
  standalone: true,
  imports: [RouterOutlet],
  template: '<nav><a class="nav-link" href="#">Link</a></nav><router-outlet />',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class ShellStub {}

@Component({
  selector: 'app-arrival-page',
  standalone: true,
  imports: [RouterOutlet],
  template: '<h1 class="page-title" tabindex="-1">Page</h1><button type="button" class="in-page">In page</button><router-outlet />',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class PageStub {}

@Component({
  selector: 'app-arrival-signed-out',
  standalone: true,
  template: '<h1>Home Account</h1><input name="field" />',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class SignedOutStub {}

/** When each claiming page was built: true once the navigation that built it had ended. */
const builtAfterEnd: boolean[] = [];
let navigationEnded = false;

/**
 * A page that lands on one of its sections when the URL carries `land`: it
 * claims the arrival as it is built, and puts focus on the section once rendered only when focus has
 * dropped to the document, so focus still where it was shows the arrival
 * moved none, and a heading focused first would keep it.
 */
@Component({
  selector: 'app-arrival-claiming',
  standalone: true,
  template: '<h1 class="page-title" tabindex="-1">Claiming</h1><button type="button" class="section">Section</button>',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class ClaimingStub implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly context = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };

  constructor() {
    builtAfterEnd.push(navigationEnded);
    if (this.route.snapshot.queryParamMap.has('land')) inject(PageArrivalService).claim();
  }

  ngOnInit(): void {
    if (this.router.url.includes('strip')) void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    focusWhenRendered(this.context, '.section', { onlyIfDropped: true });
  }
}

const routes: Routes = [
  { path: 'login', title: 'auth.pageTitle', component: SignedOutStub },
  {
    path: '',
    component: ShellStub,
    children: [
      { path: 'budgets', title: 'budget.title', component: PageStub },
      { path: 'reports', title: 'reports.title', component: PageStub },
      { path: 'claiming', title: 'about.title', component: ClaimingStub },
      { path: 'plain', component: PageStub },
      { path: 'refused', title: 'data.title', component: PageStub, canActivate: [() => false] },
      {
        path: 'household',
        title: 'household.title',
        component: PageStub,
        children: [{ path: ':hid', children: [] }]
      }
    ]
  }
];

/** As much of a dialog's ref as the arrival reads. */
interface DialogRefStub {
  state: MatDialogState;
  getState: () => MatDialogState;
}

/** As much of `MatDialog` as the arrival reads. */
interface DialogStub {
  openDialogs: DialogRefStub[];
  afterAllClosed: Subject<void>;
  afterOpened: Subject<DialogRefStub>;
}

/** A dialog in `state`, which a case moves on by writing to it. */
function dialogRef(state: MatDialogState): DialogRefStub {
  const ref: DialogRefStub = { state, getState: () => ref.state };
  return ref;
}

describe('PageArrivalService', () => {
  let harness: RouterTestingHarness;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let locale: ReturnType<typeof signal<string>>;
  let dialog: DialogStub;
  let elsewhere: HTMLButtonElement;

  const heading = (): HTMLElement | null => document.querySelector<HTMLElement>('h1.page-title');
  const find = (selector: string): HTMLElement => {
    const found = document.querySelector<HTMLElement>(selector);
    expect(found).withContext(selector).not.toBeNull();
    return found!;
  };

  /** Moves to `url` and lets the render after it settle, after-render hooks and all. */
  async function open(url: string): Promise<void> {
    navigationEnded = false;
    await harness.navigateByUrl(url);
    harness.fixture.detectChanges();
    TestBed.tick();
    await harness.fixture.whenStable();
    TestBed.tick();
  }

  beforeEach(async () => {
    builtAfterEnd.length = 0;
    navigationEnded = false;
    announcer = jasmine.createSpyObj<AnnouncerService>('AnnouncerService', ['announce']);
    locale = signal<string>('en');
    dialog = { openDialogs: [], afterAllClosed: new Subject<void>(), afterOpened: new Subject<DialogRefStub>() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideAppRouting(),
        { provide: AnnouncerService, useValue: announcer },
        { provide: MatDialog, useValue: dialog },
        {
          provide: TranslationService,
          useValue: createTranslationStub({
            currentLocale: locale,
            t: (key, params) => catalogTranslator(locale() as SupportedLocale)(key, params)
          })
        }
      ]
    });
    TestBed.inject(Router).events.subscribe(event => {
      if (event instanceof NavigationEnd) navigationEnded = true;
    });
    harness = await RouterTestingHarness.create();
    elsewhere = document.body.appendChild(document.createElement('button'));
    elsewhere.type = 'button';
  });

  afterEach(() => {
    elsewhere.remove();
    document.querySelectorAll('.cdk-overlay-container').forEach(container => container.remove());
  });

  it('is started by the app routing providers', async () => {
    await open('/budgets');
    await open('/reports');

    expect(announcer.announce).toHaveBeenCalled();
  });

  describe('an arrival at another page', () => {
    it('says the page\'s name once, politely and queued behind what is waiting', async () => {
      await open('/budgets');
      await open('/reports');

      expect(announcer.announce).toHaveBeenCalledOnceWith('Reports', 'polite', 'queue');
    });

    it('focuses the page\'s heading once the page has rendered', async () => {
      await open('/budgets');
      find('.nav-link').focus();

      await open('/reports');

      expect(document.activeElement).toBe(heading());
      expect(heading()?.textContent).toBe('Page');
    });

    it('says the name in the reader\'s language', async () => {
      await open('/budgets');
      locale.set('ja');

      await open('/reports');

      const name = catalogTranslator('ja')('reports.title');
      expect(name).not.toBe('Reports');
      expect(announcer.announce).toHaveBeenCalledOnceWith(name, 'polite', 'queue');
    });
  });

  describe('a navigation that is no arrival', () => {
    it('says nothing and moves no focus on the app\'s first page', async () => {
      elsewhere.focus();

      await open('/budgets');

      expect(announcer.announce).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(elsewhere);
    });

    it('says nothing and moves no focus on a change of query alone', async () => {
      await open('/budgets');
      elsewhere.focus();

      await open('/budgets?tab=overview');

      expect(announcer.announce).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(elsewhere);
    });

    it('says nothing and moves no focus from /household to one of its households', async () => {
      await open('/household');
      elsewhere.focus();

      await open('/household/h1');

      expect(TestBed.inject(Router).url).toBe('/household/h1');
      expect(announcer.announce).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(elsewhere);
    });

    it('says nothing and moves no focus on a navigation a guard refuses', async () => {
      await open('/budgets');
      elsewhere.focus();

      await open('/refused');

      expect(TestBed.inject(Router).url).toBe('/budgets');
      expect(announcer.announce).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(elsewhere);
    });

    it('takes the page before a refused navigation as the one it compares with', async () => {
      await open('/budgets');
      await open('/refused');

      await open('/budgets?tab=overview');

      expect(announcer.announce).not.toHaveBeenCalled();
    });
  });

  describe('a page that claims the arrival', () => {
    it('leaves focus to the page, claimed as it is built within the shell', async () => {
      await open('/budgets');
      find('.nav-link').focus();

      await open('/claiming?land=1');

      expect(announcer.announce).toHaveBeenCalledOnceWith('About', 'polite', 'queue');
      expect(document.activeElement).withContext('focus, which the page left where it was').toBe(find('.nav-link'));
    });

    it('keeps it when built after the navigation ended, as a page is on entry from sign-in', async () => {
      await open('/login');
      find('input[name="field"]').focus();

      await open('/claiming?land=1');

      expect(builtAfterEnd).withContext('the page, built once the navigation had ended').toEqual([true]);
      expect(announcer.announce).toHaveBeenCalledOnceWith('About', 'polite', 'queue');
      expect(document.activeElement).toBe(find('.section'));
    });

    it('keeps it through a query-stripping navigation the page starts before the render', async () => {
      await open('/budgets');
      find('.nav-link').focus();

      await open('/claiming?land=1&strip=1');

      expect(TestBed.inject(Router).url).toBe('/claiming');
      expect(document.activeElement).withContext('focus, which the page left where it was').toBe(find('.nav-link'));
    });

    it('does not outlive a first page that claimed with no arrival to hand it to', async () => {
      await open('/claiming?land=1');
      await open('/reports');

      await open('/claiming');

      expect(document.activeElement).toBe(heading());
      expect(heading()?.textContent).toBe('Claiming');
    });

    it('does not outlive its arrival when the next page is one without a title', async () => {
      await open('/budgets');
      await open('/claiming?land=1');
      await open('/plain');

      await open('/claiming');

      expect(document.activeElement).toBe(heading());
      expect(heading()?.textContent).toBe('Claiming');
    });

    it('leaves focus to the page that claimed when an arrival before it was never rendered', async () => {
      const router = TestBed.inject(Router);
      await open('/budgets');
      find('.nav-link').focus();

      await router.navigateByUrl('/reports');
      await router.navigateByUrl('/claiming?land=1');
      TestBed.tick();
      await harness.fixture.whenStable();
      TestBed.tick();

      expect(document.activeElement).toBe(find('.nav-link'));
    });

    it('focuses the heading of the page last arrived at when no arrival before it was rendered', async () => {
      const router = TestBed.inject(Router);
      await open('/budgets');
      find('.nav-link').focus();

      await router.navigateByUrl('/reports');
      await router.navigateByUrl('/claiming');
      TestBed.tick();
      await harness.fixture.whenStable();
      TestBed.tick();

      expect(document.activeElement).toBe(heading());
      expect(heading()?.textContent).toBe('Claiming');
    });
  });

  describe('focus that stays where it is', () => {
    it('stays under an open dialog, the name said all the same', async () => {
      await open('/budgets');
      elsewhere.focus();
      dialog.openDialogs.push(dialogRef(MatDialogState.OPEN));

      await open('/reports');

      expect(announcer.announce).toHaveBeenCalledOnceWith('Reports', 'polite', 'queue');
      expect(document.activeElement).toBe(elsewhere);
    });

    it('stays inside the overlay container, the name said all the same', async () => {
      const container = document.body.appendChild(document.createElement('div'));
      container.className = 'cdk-overlay-container';
      const inOverlay = container.appendChild(document.createElement('button'));
      inOverlay.type = 'button';
      await open('/budgets');
      inOverlay.focus();

      await open('/reports');

      expect(announcer.announce).toHaveBeenCalledOnceWith('Reports', 'polite', 'queue');
      expect(document.activeElement).toBe(inOverlay);
    });

    it('stays on a page without the shell\'s heading, as sign-in and the lock screen are, the name said', async () => {
      await open('/budgets');
      elsewhere.focus();

      await open('/login');

      expect(announcer.announce).toHaveBeenCalledOnceWith('Sign in', 'polite', 'queue');
      expect(document.activeElement).toBe(elsewhere);
      expect(heading()).toBeNull();
    });
  });
});
