export const HETZNER_TEST_TOKEN = 'hetzner-test-token';
export const HETZNER_TEST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';

export const hetznerServer = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 42,
  name: 'web',
  status: 'running',
  public_net: { ipv4: { ip: '1.2.3.4' } },
  private_net: [{ ip: '10.0.0.2' }],
  server_type: { name: 'cx23' },
  location: { name: 'fsn1', city: 'Falkenstein' },
  datacenter: { name: 'fsn1-dc14' },
  image: { name: 'ubuntu-26.04', description: 'Ubuntu 26.04' },
  ...over,
});

export const hetznerServerType = (name: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  name,
  description: name.toUpperCase(),
  cores: 2,
  memory: 4,
  disk: 40,
  deprecated: false,
  architecture: 'x86',
  prices: [
    { location: 'fsn1', price_hourly: { gross: '0.0060' }, price_monthly: { gross: '3.9900' } },
    { location: 'sin', price_hourly: { gross: '0.0100' }, price_monthly: { gross: '6.4900' } },
  ],
  ...over,
});
