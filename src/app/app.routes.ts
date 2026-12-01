import { Routes } from '@angular/router';
import { workspaceGuard } from './guards/workspace.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'landing' },
  {
    path: 'landing',
    loadComponent: () =>
      import('./pages/landing/landing.page').then((m) => m.LandingPageComponent),
  },
  {
    path: 'lote',
    loadComponent: () => import('./pages/batch/batch.page').then((m) => m.BatchPageComponent),
  },
  {
    path: 'traslado',
    loadComponent: () =>
      import('./pages/transfer/transfer.page').then((m) => m.TransferPageComponent),
  },
  {
    path: 'proyectos',
    loadComponent: () =>
      import('./pages/projects/projects.page').then((m) => m.ProjectsPageComponent),
  },
  {
    path: 'workspace',
    canActivate: [workspaceGuard],
    loadComponent: () =>
      import('./pages/workspace/workspace.page').then((m) => m.WorkspacePageComponent),
  },
  { path: '**', redirectTo: 'landing' },
];
