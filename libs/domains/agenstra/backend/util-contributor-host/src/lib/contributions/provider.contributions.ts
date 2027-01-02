import { type ContributionType, defineContributionType } from '@forepath/shared/backend/util-contributors';

import type { DeploymentPipelineProvider } from '../deployments/deployment-provider.interface';
import type { ExternalContextImportProvider } from '../imports/context-import-provider.interface';

/** Runs deployments of workspaces: `contributes: [deploymentPipeline(new GitHubPipeline())]`. */
export const deploymentPipeline: ContributionType<DeploymentPipelineProvider> =
  defineContributionType<DeploymentPipelineProvider>({
    id: 'agenstra.deployment-pipeline',
    validate: ({ provider, displayName, authTypes }, { key }) => {
      if (provider !== key) return `its provider "${provider}" is not "${key}"`;

      if (!displayName) return 'the pipeline has no name';

      return authTypes?.length ? null : 'it names no way to sign in';
    },
  });

/** Brings tickets or knowledge of another system into workspaces. Its type has to be the key of the contributor. */
export const contextImport: ContributionType<ExternalContextImportProvider> =
  defineContributionType<ExternalContextImportProvider>({
    id: 'agenstra.context-import',
    validate: (provider, { key }) => {
      if (provider.getType?.() !== key) return `its type "${provider.getType?.()}" is not "${key}"`;

      return typeof provider.runImport === 'function' ? null : 'it cannot run an import';
    },
  });
