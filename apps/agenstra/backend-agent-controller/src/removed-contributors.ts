import { AGENSTRA_CONTROLLER_APPLICATION } from '@forepath/agenstra/backend/feature-agent-controller';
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
    application: AGENSTRA_CONTROLLER_APPLICATION,
  });
}
