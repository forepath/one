import type { DeploymentPipelineProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { DeploymentProviderRegistry } from './deployment-provider.registry';

describe('DeploymentProviderRegistry', () => {
  const first = { provider: 'first' } as DeploymentPipelineProvider;
  const second = { provider: 'second' } as DeploymentPipelineProvider;
  const registry = new DeploymentProviderRegistry();

  registry.registerProvider(first);
  registry.registerProvider(second);

  it('returns the adapter per provider', () => {
    expect(registry.get('first')).toBe(first);
    expect(registry.find('second')).toBe(second);
    expect(registry.list()).toEqual([first, second]);
  });

  it('rejects unknown providers', () => {
    expect(registry.find('bitbucket')).toBeNull();
    expect(() => registry.get('bitbucket')).toThrow(new BadRequestException('Unsupported deployment provider'));
  });
});
