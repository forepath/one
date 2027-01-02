import { QUICK_SEARCH_RECORDS, type QuickSearchRecordsApi } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { isAdministrativeRole } from '@forepath/shared/backend/util-access';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { QuickSearchUser } from '../types/quick-search.types';

/** A burst of typing asks once which pages the caller has. Records are always read with the caller's rights. */
const CACHE_MS = 30_000;
const CACHE_ENTRIES = 500;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

/** Knows which pages of add-ons the caller has in the sidebar. */
@Injectable()
export class AddonPagesService {
  private readonly logger = new Logger(AddonPagesService.name);
  private readonly known = new Map<string, { until: number; pages: Promise<ReadonlySet<string>> }>();

  constructor(@Inject(QUICK_SEARCH_RECORDS) private readonly records: QuickSearchRecordsApi) {}

  /** As `<area>:<id of the entry>`. Empty when the pages are not available, so that the rest is still found. */
  async listFor(user: QuickSearchUser): Promise<ReadonlySet<string>> {
    const isAdmin = user.isApiKeyAuth || isAdministrativeRole(user.userRole);
    const userId = user.userId ?? NIL_UUID;
    const key = [getRequiredTenantId(), userId, isAdmin].join();
    const known = this.known.get(key);
    const now = Date.now();

    if (known && known.until > now) return await known.pages;

    if (this.known.size >= CACHE_ENTRIES) this.known.clear();

    const pages = this.loadPages(userId, isAdmin).catch((error: Error) => {
      this.logger.error(`Module pages for the quick search not available: ${error.message}`);
      this.known.delete(key);

      return new Set<string>();
    });

    this.known.set(key, { until: now + CACHE_MS, pages });

    return await pages;
  }

  private async loadPages(userId: string, isAdmin: boolean): Promise<ReadonlySet<string>> {
    const { customer, admin } = await this.records.listAddonPages({ userId, isAdmin });

    return new Set([...customer.map(({ id }) => `customer:${id}`), ...admin.map(({ id }) => `admin:${id}`)]);
  }
}
