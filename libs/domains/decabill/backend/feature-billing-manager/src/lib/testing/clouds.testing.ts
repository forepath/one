import {
  registerProviderEnvDefaultFields,
  registerProviderProvisioningDefaults,
} from '@forepath/decabill/backend/util-contributor-host';

/** Hetzner and DigitalOcean with the values that their contributors register in the application. */
export function registerTestClouds(): void {
  const token = (envKey: string) => [{ envKey, label: 'API token', sensitive: true, type: 'string' as const }];

  registerProviderEnvDefaultFields('hetzner', token('HETZNER_API_TOKEN'));
  registerProviderEnvDefaultFields('digital-ocean', token('DIGITALOCEAN_API_TOKEN'));
  registerProviderProvisioningDefaults('hetzner', { region: 'fsn1', serverType: 'cx11' });
  registerProviderProvisioningDefaults('digital-ocean', { region: 'fra1', serverType: 's-1vcpu-1gb' });
}
