import {
  defineAgenstraContributor,
  deploymentPipeline,
  type DeploymentPipelineProvider,
} from '@forepath/agenstra/backend/util-contributor-host';

import { DeploymentProviderRegistry } from '../providers/deployment/deployment-provider.registry';

import { checkControllerRegistrations } from './agenstra-controller-application';
import { acceptDeploymentPipelines } from './register-deployment-pipeline';

const pipeline = {
  provider: 'acme',
  displayName: 'Acme',
  authTypes: ['token'],
} as unknown as DeploymentPipelineProvider;
const registration = defineAgenstraContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [deploymentPipeline(pipeline)],
});

describe('deployment pipelines of contributors', () => {
  it('can be used by deployment connections', () => {
    const registry = new DeploymentProviderRegistry();

    acceptDeploymentPipelines.register({ registration, get: () => registry as never }, pipeline);

    expect(registry.get('acme')).toBe(pipeline);
  });

  it('are accepted by the agent controller', () => {
    expect(checkControllerRegistrations([registration]).contributors).toEqual([registration]);
  });
});
