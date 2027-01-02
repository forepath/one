export const DIGITAL_OCEAN_TEST_TOKEN = 'digital-ocean-test-token';
export const DIGITAL_OCEAN_TEST_KEY =
  'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';

export const droplet = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 42,
  name: 'web',
  status: 'active',
  created_at: new Date().toISOString(),
  size_slug: 's-1vcpu-1gb',
  region: { slug: 'fra1', name: 'Frankfurt 1' },
  networks: {
    v4: [
      { ip_address: '10.0.0.2', type: 'private' },
      { ip_address: '1.2.3.4', type: 'public' },
    ],
  },
  image: { slug: 'ubuntu-26-04-x64', distribution: 'Ubuntu', name: '26.04 (LTS) x64' },
  ...over,
});

export const dropletSize = (slug: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  slug,
  memory: 1024,
  vcpus: 1,
  disk: 25,
  price_monthly: 6,
  price_hourly: 0.00893,
  available: true,
  regions: ['fra1', 'nyc3'],
  ...over,
});
