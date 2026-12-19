import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/login/login.component';
import { authGuard, lockGuard, publicGuard } from './core/guards';
import { MainLayoutComponent } from './shared/layout/main-layout/main-layout.component';

/**
 * The app's route table. `/household/:hid` is a child of `/household` with
 * nothing of its own, not a second route to the page, because the router
 * rebuilds a page a navigation moves to another route entry, and a rebuild
 * would close and reopen every household listener and send focus to the
 * document.
 *
 * `offlineWrites: false` marks a page whose changes need a connection: the
 * shell's offline line, which elsewhere says changes are saved when the
 * connection returns, leaves that promise out there and under it.
 */
export const routes: Routes = [
  {
    path: 'login',
    title: 'auth.pageTitle',
    component: LoginComponent,
    canActivate: [publicGuard],
  },
  {
    path: 'lock',
    title: 'appLock.title',
    canActivate: [lockGuard],
    loadComponent: () =>
      import('./features/auth/app-lock/app-lock.component').then(m => m.AppLockComponent),
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        title: 'dashboard.title',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent)
      },
      {
        path: 'transactions',
        title: 'transactions.title',
        loadComponent: () =>
          import('./features/transactions/transactions.component')
            .then(m => m.TransactionsComponent)
      },
      {
        path: 'budgets',
        title: 'budget.title',
        loadComponent: () =>
          import('./features/budgets/budgets.component').then(m => m.BudgetsComponent)
      },
      {
        path: 'reports',
        title: 'reports.title',
        loadComponent: () =>
          import('./features/reports/reports.component').then(m => m.ReportsComponent)
      },
      {
        path: 'settings',
        title: 'settings.title',
        loadComponent: () =>
          import('./features/settings/settings.component').then(m => m.SettingsComponent)
      },
      {
        path: 'ai',
        title: 'aiPage.title',
        loadComponent: () =>
          import('./features/settings/ai-settings-page/ai-settings-page.component')
            .then(m => m.AiSettingsPageComponent)
      },
      {
        path: 'about',
        title: 'about.title',
        loadComponent: () =>
          import('./features/about/about.component').then(m => m.AboutComponent)
      },
      {
        path: 'data',
        title: 'data.title',
        loadComponent: () =>
          import('./features/data/data-hub.component').then(m => m.DataHubComponent)
      },
      {
        path: 'household',
        title: 'household.title',
        data: { offlineWrites: false },
        loadComponent: () =>
          import('./features/household/household.component').then(m => m.HouseholdComponent),
        children: [{ path: ':hid', children: [] }]
      },
      {
        path: 'search-history',
        title: 'aiSearch.historyPageTitle',
        loadComponent: () =>
          import('./features/ai/search-history/search-answer-history.component')
            .then(m => m.SearchAnswerHistoryComponent)
      },
      {
        path: 'import/file',
        title: 'import.title',
        loadComponent: () =>
          import('./features/ai/import/import-wizard/import-wizard.component')
            .then(m => m.ImportWizardComponent)
      },
      {
        path: 'import/history',
        title: 'import.history',
        loadComponent: () =>
          import('./features/ai/import/import-history/import-history.component')
            .then(m => m.ImportHistoryComponent)
      },
      { path: 'settings/import', redirectTo: '/import/file', pathMatch: 'full' },
      { path: 'settings/import/history', redirectTo: '/import/history', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '' },
];
