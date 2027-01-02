import { DECABILL_APPLICATION } from '@forepath/decabill/backend';
import { startRemovedContributorsCommand } from '@forepath/shared/backend/util-contributor-packages';

import { loadPackages } from './packages/load-packages';
import { createRegistrations } from './registrations';
import { typeormConfig } from './typeorm.config';

/** Shows or deletes the data of packages that are no longer installed, see `removed-contributors` in the docs. */
export async function showRemovedContributors(args: readonly string[]): Promise<void> {
  const installed = await loadPackages();

  await startRemovedContributorsCommand({
    args,
    dataSourceOptions: typeormConfig,
    registrations: createRegistrations(installed),
    packages: installed.packages,
    application: DECABILL_APPLICATION,
    rows: [{ table: 'billing_contributor_job_runs', keyColumn: 'source_key' }],
  });
}
