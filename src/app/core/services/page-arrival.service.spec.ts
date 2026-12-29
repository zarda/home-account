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
import { keepTheTitleWhereFound } from './testing/page-title';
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
  keepTheTitleWhereFound();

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

    it('still says the page lands the reader itself once the arrival has rendered, for the shell that asks then', async () => {
      const arrival = TestBed.inject(PageArrivalService);
      await open('/budgets');
      expect(arrival.landsItself()).withContext('a page that claimed nothing').toBeFalse();

      await open('/claiming?land=1');
      expect(arrival.landsItself()).withContext('the claiming page, its arrival rendered and handled').toBeTrue();

      await open('/reports');
      expect(arrival.landsItself()).withContext('the next page').toBeFalse();

      await open('/claiming');
      expect(arrival.landsItself()).withContext('the same page, arrived at with no claim').toBeFalse();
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

  describe('an arrival a closing dialog started', () => {
    let inOverlay: HTMLButtonElement;

    /** Lets the render after a change settle, after-render hooks and all. */
    async function settle(): Promise<void> {
      harness.fixture.detectChanges();
      TestBed.tick();
      await harness.fixture.whenStable();
      TestBed.tick();
    }

    /** Opens a dialog in `state`, focus inside it as Material traps it. */
    function show(state: MatDialogState): DialogRefStub {
      const ref = dialogRef(state);
      dialog.openDialogs.push(ref);
      dialog.afterOpened.next(ref);
      inOverlay.focus();
      return ref;
    }

    /** Ends every dialog's exit as Material does: focus back to `opener` first, then the word that all have closed. */
    async function closeAll(opener: HTMLElement = elsewhere): Promise<void> {
      opener.focus();
      dialog.openDialogs.length = 0;
      dialog.afterAllClosed.next();
      await settle();
    }

    beforeEach(() => {
      const container = document.body.appendChild(document.createElement('div'));
      container.className = 'cdk-overlay-container';
      inOverlay = container.appendChild(document.createElement('button'));
      inOverlay.type = 'button';
    });

    it('moves no focus while the dialog is closing, and focuses the heading once it has closed', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      expect(document.activeElement).withContext('focus, while the dialog is closing').toBe(inOverlay);

      await closeAll();

      expect(document.activeElement).toBe(heading());
      expect(heading()?.textContent).toBe('Page');
    });

    it('says the page\'s name once, as the page arrives and not again as the dialog closes', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      expect(announcer.announce).toHaveBeenCalledOnceWith('Reports', 'polite', 'queue');

      await closeAll();

      expect(announcer.announce).toHaveBeenCalledTimes(1);
    });

    it('waits for every dialog when more than one is closing', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);
      show(MatDialogState.CLOSING);

      await open('/reports');
      dialog.openDialogs.pop();
      await settle();
      expect(document.activeElement).withContext('focus, one dialog still closing').toBe(inOverlay);

      await closeAll();

      expect(document.activeElement).toBe(heading());
    });

    it('focuses the heading when the move was started before the close, as apply filters does', async () => {
      await open('/budgets');
      const ref = show(MatDialogState.OPEN);

      const moved = TestBed.inject(Router).navigateByUrl('/reports');
      ref.state = MatDialogState.CLOSING;
      await moved;
      await settle();
      expect(document.activeElement).withContext('focus, while the dialog is closing').toBe(inOverlay);

      await closeAll();

      expect(document.activeElement).toBe(heading());
    });

    it('moves no focus under a dialog that stays open, before it closes or after', async () => {
      await open('/budgets');
      show(MatDialogState.OPEN);

      await open('/reports');
      expect(document.activeElement).withContext('focus, under the open dialog').toBe(inOverlay);
      expect(dialog.afterAllClosed.observed).withContext('a wait for the dialog to close').toBeFalse();

      await closeAll();

      expect(document.activeElement).toBe(elsewhere);
    });

    it('moves no focus when one dialog is closing over another that stays open', async () => {
      await open('/budgets');
      const under = show(MatDialogState.OPEN);
      show(MatDialogState.CLOSING);

      await open('/reports');
      dialog.openDialogs.pop();
      await settle();
      under.state = MatDialogState.CLOSING;
      await closeAll();

      expect(document.activeElement).toBe(elsewhere);
    });

    it('focuses only the newer heading when a second arrival comes while it waits', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      await open('/claiming');
      expect(document.activeElement).withContext('focus, while the dialog is closing').toBe(inOverlay);

      await closeAll();

      expect(document.activeElement).toBe(heading());
      expect(heading()?.textContent).toBe('Claiming');
    });

    it('leaves a second arrival\'s claim standing, the first arrival\'s hand-off moving nothing', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      await open('/claiming?land=1');
      await closeAll();

      expect(document.activeElement).toBe(elsewhere);
    });

    it('moves no focus on an arrival the page has claimed, before the dialog has closed or after', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/claiming?land=1');
      expect(document.activeElement).withContext('focus, while the dialog is closing').toBe(inOverlay);
      expect(dialog.afterAllClosed.observed).withContext('a wait for the dialog to close').toBeFalse();

      await closeAll();

      expect(document.activeElement).toBe(elsewhere);
    });

    it('gives the hand-off up when a dialog opens while it waits, and moves nothing once that one closes', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      expect(dialog.afterAllClosed.observed).withContext('a wait for the dialog to close').toBeTrue();
      show(MatDialogState.OPEN);
      expect(dialog.afterAllClosed.observed).withContext('the wait, a dialog opened').toBeFalse();

      await closeAll();

      expect(document.activeElement).toBe(elsewhere);
    });

    it('moves no focus when it rests in an overlay after the close', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      await closeAll(inOverlay);

      expect(document.activeElement).toBe(inOverlay);
    });

    it('moves no focus when a dialog is open again by the render after the close', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      elsewhere.focus();
      dialog.openDialogs.length = 0;
      dialog.afterAllClosed.next();
      dialog.openDialogs.push(dialogRef(MatDialogState.OPEN));
      await settle();

      expect(document.activeElement).toBe(elsewhere);
    });

    it('drops the wait when the service is destroyed', async () => {
      await open('/budgets');
      show(MatDialogState.CLOSING);

      await open('/reports');
      expect(dialog.afterAllClosed.observed).withContext('a wait for the dialog to close').toBeTrue();

      TestBed.resetTestingModule();

      expect(dialog.afterAllClosed.observed).withContext('the wait, the service gone').toBeFalse();
      expect(dialog.afterOpened.observed).toBeFalse();
      expect(() => dialog.afterAllClosed.next()).not.toThrow();
    });
  });
});
