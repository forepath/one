import * as angularCommon from '@angular/common';
import * as angularCommonHttp from '@angular/common/http';
import * as angularCore from '@angular/core';
import * as angularCoreRxjsInterop from '@angular/core/rxjs-interop';
import * as angularForms from '@angular/forms';
import * as angularPlatformBrowser from '@angular/platform-browser';
import * as angularRouter from '@angular/router';
import * as decabillHost from '@forepath/decabill/frontend/util-contributor-host';
import * as uiComponents from '@forepath/shared/frontend/ui-components';
import type { SharedModules } from '@forepath/shared/frontend/util-contributor-loader';
import * as contributorUi from '@forepath/shared/frontend/util-contributor-ui';
import * as ngrxEffects from '@ngrx/effects';
import * as ngrxStore from '@ngrx/store';
import * as rxjs from 'rxjs';
import * as rxjsOperators from 'rxjs/operators';

/**
 * What this console gives to the pages of installed packages, so that it exists only once. This file is only loaded when
 * there is such a package. Everything in `SHARED_CONSOLE_PACKAGES` has to be here.
 */
export const SHARED_MODULES: SharedModules = {
  '@angular/common': angularCommon,
  '@angular/common/http': angularCommonHttp,
  '@angular/core': angularCore,
  '@angular/core/rxjs-interop': angularCoreRxjsInterop,
  '@angular/forms': angularForms,
  '@angular/platform-browser': angularPlatformBrowser,
  '@angular/router': angularRouter,
  '@forepath/decabill/frontend/util-contributor-host': decabillHost,
  '@forepath/shared/frontend/ui-components': uiComponents,
  '@forepath/shared/frontend/util-contributor-ui': contributorUi,
  '@ngrx/effects': ngrxEffects,
  '@ngrx/store': ngrxStore,
  rxjs,
  'rxjs/operators': rxjsOperators,
};
