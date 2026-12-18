import { Global, Module } from '@nestjs/common';

import { DnsProviderFactory } from '../dns/providers/dns-provider.factory';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';
import { NodeExecutionService } from '../services/node-execution.service';
import { ProviderModuleRegistryService } from '../services/provider-module-registry.service';
import { ProviderRegistryService } from '../services/provider-registry.service';
import { SshExecutorService } from '../services/ssh-executor.service';

/**
 * Host singletons that first-party and env-loaded contributor Nest modules inject.
 * Kept global so contributor modules do not import BillingModule (circular).
 */
@Global()
@Module({
  providers: [
    AddonModuleRegistryService,
    IntegratedStackRegistryService,
    ProviderRegistryService,
    ProviderModuleRegistryService,
    SshExecutorService,
    NodeExecutionService,
    // Registry of DNS providers (Cloudflare and DYNAMIC_DNS_PROVIDERS, registered by BillingModule): one instance for
    // the core DNS services and the DNS Manager contributor.
    DnsProviderFactory,
  ],
  exports: [
    AddonModuleRegistryService,
    IntegratedStackRegistryService,
    ProviderRegistryService,
    ProviderModuleRegistryService,
    SshExecutorService,
    NodeExecutionService,
    DnsProviderFactory,
  ],
})
export class BillingContributorHostModule {}
