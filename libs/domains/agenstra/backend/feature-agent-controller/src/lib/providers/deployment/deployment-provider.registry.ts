import type { DeploymentPipelineProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Injectable } from '@nestjs/common';

/** The pipelines that deployment connections can use. Contributors bring them. */
@Injectable()
export class DeploymentProviderRegistry {
  private readonly providers = new Map<string, DeploymentPipelineProvider>();

  registerProvider(provider: DeploymentPipelineProvider): void {
    this.providers.set(provider.provider, provider);
  }

  find(provider: string): DeploymentPipelineProvider | null {
    return this.providers.get(provider) ?? null;
  }

  get(provider: string): DeploymentPipelineProvider {
    const adapter = this.find(provider);

    if (!adapter) {
      throw new BadRequestException('Unsupported deployment provider');
    }

    return adapter;
  }

  list(): DeploymentPipelineProvider[] {
    return [...this.providers.values()];
  }
}
