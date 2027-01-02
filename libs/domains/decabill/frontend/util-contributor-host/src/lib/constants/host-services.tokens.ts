import { InjectionToken } from '@angular/core';

import type { CodeEditorLoader } from '../types/code-editor.types';
import type { ConsoleCapabilitiesApi } from '../types/console-capabilities.types';
import type { ConsoleFrameHostApi } from '../types/console-frame.types';
import type { ContributorOffersApi } from '../types/contributor-offer.types';
import type { CountryOption } from '../types/country.types';
import type { PageTabsApi } from '../types/page-tab.types';
import type { QuickSearchHostApi } from '../types/quick-search-host.types';
import type { SecondFactorApi } from '../types/second-factor.types';

export const CONSOLE_CAPABILITIES = new InjectionToken<ConsoleCapabilitiesApi>('DECABILL_CONSOLE_CAPABILITIES');
/** For the area `platform` only. */
export const CONSOLE_FRAME_HOST = new InjectionToken<ConsoleFrameHostApi>('DECABILL_CONSOLE_FRAME_HOST');
export const QUICK_SEARCH_HOST = new InjectionToken<QuickSearchHostApi>('DECABILL_QUICK_SEARCH_HOST');

export const CODE_EDITOR = new InjectionToken<CodeEditorLoader>('DECABILL_CODE_EDITOR');
export const PAGE_TABS = new InjectionToken<PageTabsApi>('DECABILL_PAGE_TABS');
export const CONTRIBUTOR_OFFERS = new InjectionToken<ContributorOffersApi>('DECABILL_CONTRIBUTOR_OFFERS');

/** Countries of addresses, sorted by name. */
export const COUNTRIES = new InjectionToken<readonly CountryOption[]>('DECABILL_COUNTRIES');
export const SECOND_FACTOR = new InjectionToken<SecondFactorApi>('DECABILL_SECOND_FACTOR');
/** People sign in with a password of this console and can confirm it. Accounts of a sign-in service have none. */
export const HAS_ACCOUNT_PASSWORD = new InjectionToken<boolean>('DECABILL_HAS_ACCOUNT_PASSWORD');
