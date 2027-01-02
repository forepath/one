import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { defineDecabillAreaUi, navigationUi } from '@forepath/decabill/frontend/util-contributor-host';
import { provideFpcControlSize } from '@forepath/shared/frontend/ui-components';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { signingNavigation } from './labels/signing-navigation.labels';
import { SIGNING_SETTING_LABELS } from './labels/signing-settings.labels';
import { DocumentVerificationService } from './services/document-verification.service';
import { SigningKeysService } from './services/signing-keys.service';
import * as documentVerificationEffects from './state/document-verification/document-verification.effects';
import { DocumentVerificationFacade } from './state/document-verification/document-verification.facade';
import {
  DOCUMENT_VERIFICATION_STATE,
  documentVerificationReducer,
} from './state/document-verification/document-verification.reducer';
import { signingKeysEffects } from './state/signing-keys/signing-keys.effects';
import { SigningKeysFacade } from './state/signing-keys/signing-keys.facade';
import { SIGNING_KEYS_STATE, signingKeysReducer } from './state/signing-keys/signing-keys.reducer';

/** Keys that documents are signed with and the public check of documents. */
export default defineDecabillAreaUi({
  key: 'signing',
  displayName: () => $localize`:@@signing-keys-page-title:Signing keys`,
  labels: { settings: SIGNING_SETTING_LABELS },
  contributes: [navigationUi(signingNavigation)],
});

/** The list of keys. The application decides who may open it. */
export function createSigningKeysRoutes(
  canActivate: CanActivateFn[],
  path = 'administration/documents/signing-keys',
): Route[] {
  return [
    {
      path,
      pathMatch: 'full',
      canActivate,
      title: () => buildPageTitle($localize`:@@signing-keys-page-title:Signing keys`),
      providers: [
        SigningKeysService,
        SigningKeysFacade,
        provideState(SIGNING_KEYS_STATE, signingKeysReducer),
        provideEffects(signingKeysEffects),
      ],
      loadComponent: () =>
        import('./pages/signing-keys-page/signing-keys-page.component').then((m) => m.SigningKeysPageComponent),
    },
  ];
}

/** Everybody may check a document, also without an account. */
export function createVerifyRoutes(path = 'verify'): Route[] {
  return [
    {
      path,
      title: () => buildPageTitle($localize`:@@signing-verify-page:Verify document`),
      providers: [
        provideFpcControlSize('md'),
        DocumentVerificationService,
        DocumentVerificationFacade,
        provideState(DOCUMENT_VERIFICATION_STATE, documentVerificationReducer),
        provideEffects({ ...documentVerificationEffects }),
      ],
      loadComponent: () => import('./pages/verify-page/verify-page.component').then((m) => m.VerifyPageComponent),
    },
  ];
}
