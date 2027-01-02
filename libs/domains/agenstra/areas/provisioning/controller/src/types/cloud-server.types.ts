import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

/** A cloud and the name under which it is offered. */
export interface CloudServerProviderDefinition {
  key: string;
  displayName: string;
  provider: CloudProvider;
}
