import type { MigrationInterface } from 'typeorm';
import type { DeclaredChildAddon } from '../addons/addon-children.utils';
import type { ServiceTabDefinition } from '../addons/service-detail-tabs.utils';
import type { ContributorJobDefinition } from '../jobs/contributor-job.types';

/**
 * Code module keyed by script `key` (mirrors addon moduleKey).
 * Use DYNAMIC_SCRIPT_MODULES for product-specific UI tabs without changing the DB schema.
 */
export interface ScriptModule {
  /** Must match `billing_scripts.key` for the contributing template. */
  readonly key: string;
  readonly displayName: string;
  readonly serviceTabs?: ServiceTabDefinition[];
  /**
   * Child addons (by catalog addon key) selected together with this template. Shown locked in the admin UI;
   * admins may add further children on the script.
   */
  readonly childAddons?: DeclaredChildAddon[];
  readonly jobs?: ContributorJobDefinition[];
  readonly migrations?: Array<new () => MigrationInterface>;
}
