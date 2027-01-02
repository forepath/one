import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BillingCapabilitiesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import type {
  QuickSearchHostApi,
  QuickSearchPageArea,
  QuickSearchPageText,
  QuickSearchRecordKind,
} from '@forepath/decabill/frontend/util-contributor-host';
import { adminGuard, adminOnlyGuard, authGuard } from '@forepath/identity/frontend';

import { consoleModeOfUrl } from '../container/console-mode';
import { adminDocumentsLegacyTabRedirect } from '../documents/admin/admin-documents-routing';
import { accountingEnabledGuard, accountingGlobalAccessGuard } from '../guards/accounting-enabled.guard';
import { billingAdminGuard } from '../guards/billing-admin.guard';
import { contributorPageGuard } from '../guards/contributor-page.guard';
import { datevExportEnabledGuard } from '../guards/datev-export-enabled.guard';
import { QUICK_SEARCH_PARTS } from '../quick-search/quick-search-parts';

import { CONTRIBUTOR_UI_MODULES } from './contributor-ui.tokens';

/** What the quick search has to know about the pages and records of this console. */
@Injectable()
export class QuickSearchHostService implements QuickSearchHostApi {
  private readonly isAccountingGlobal = toSignal(inject(BillingCapabilitiesFacade).accountingGlobalAccess$, {
    initialValue: false,
  });
  private readonly contributors = inject(CONTRIBUTOR_UI_MODULES);

  listKinds(): Record<string, QuickSearchRecordKind> {
    return Object.assign(
      {},
      ...QUICK_SEARCH_PARTS.map(({ kinds }) => kinds?.()),
      ...this.contributors.map(({ quickSearchKinds }) => quickSearchKinds?.()),
    );
  }

  listPageTexts(): Record<string, QuickSearchPageText> {
    return Object.assign({}, ...QUICK_SEARCH_PARTS.map(({ pageTexts }) => pageTexts?.()));
  }

  listParameterPages(): string[] {
    return QUICK_SEARCH_PARTS.flatMap(({ parameterPages = [] }) => parameterPages);
  }

  listOpenGuards({ isAdminOnlyOpen }: { isAdminOnlyOpen: boolean }): ReadonlySet<unknown> {
    return new Set<unknown>([
      authGuard,
      adminGuard,
      billingAdminGuard,
      contributorPageGuard,
      accountingEnabledGuard,
      datevExportEnabledGuard,
      adminDocumentsLegacyTabRedirect,
      ...(isAdminOnlyOpen ? [adminOnlyGuard] : []),
      ...(this.isAccountingGlobal() ? [accountingGlobalAccessGuard] : []),
    ]);
  }

  findPageArea(path: string): QuickSearchPageArea {
    return consoleModeOfUrl(path);
  }
}
