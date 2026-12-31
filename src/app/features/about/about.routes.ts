import { inject } from '@angular/core';
import { CanDeactivateFn, Router, Routes } from '@angular/router';
import { AboutPage } from './pages/about';

// While the sign-out warning is open, going back means "Cancelar" (FR-025). A navigation the
// app starts itself is not held.
export const closeDialogOnBack: CanDeactivateFn<AboutPage> = (page) => {
  const trigger = inject(Router).currentNavigation()?.trigger;
  if (trigger !== 'popstate' || !page.dialogOpen()) return true;
  page.dialogOpen.set(false);
  return false;
};

export const ABOUT_ROUTES: Routes = [
  { path: '', component: AboutPage, canDeactivate: [closeDialogOnBack] },
];
