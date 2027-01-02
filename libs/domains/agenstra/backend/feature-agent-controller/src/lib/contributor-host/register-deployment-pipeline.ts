import { type DeploymentPipelineProvider, deploymentPipeline } from '@forepath/agenstra/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

import { DeploymentProviderRegistry } from '../providers/deployment/deployment-provider.registry';

function registerDeploymentPipeline({ get }: ContributionHost, pipeline: DeploymentPipelineProvider): void {
  get(DeploymentProviderRegistry).registerProvider(pipeline);
}

/** Administrators can create deployment connections for a pipeline. */
export const acceptDeploymentPipelines = accept(deploymentPipeline, registerDeploymentPipeline);
