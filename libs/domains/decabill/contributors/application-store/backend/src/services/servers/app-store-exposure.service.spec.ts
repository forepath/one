import { AppStoreExposureService } from './app-store-exposure.service';

const http = (kind: string, fqdn: string, more: object = {}) => ({ web: { enabled: true, kind, fqdn, ...more } });
const installation = (bindings: object, more: object = {}) =>
  ({ id: 'app', name: 'one', role: 'app', bindings: { http: {}, ports: {}, ...bindings }, ...more }) as never;
const service = (modules: object = { dnsManager: true, networkManager: true }) =>
  ({ subscription: { id: 'sub' }, item: { id: 'item' }, ownerUserId: 'owner', modules }) as never;

describe('AppStoreExposureService', () => {
  const setup = () => {
    const access = { publicIpv4: jest.fn(() => '203.0.113.5') };
    const leases = { releaseLeases: jest.fn(async () => ['old.example.net']), publishLeases: jest.fn() };
    const dns = {
      listOwnedRecords: jest.fn(async (): Promise<object[]> => []),
      removeOwnedRecords: jest.fn(),
      ensureOwnedRecord: jest.fn(),
    };
    const network = { peekReadiness: jest.fn(async () => 'ready'), applyOwnedChange: jest.fn() };
    const log: string[] = [];
    const exposure = new AppStoreExposureService(
      access as never,
      { owner: (ref: string) => ({ module: 'application-store', ref }) } as never,
      leases as never,
      dns as never,
      network as never,
    );

    return { access, leases, dns, network, log, exposure };
  };
  const owner = { module: 'application-store', ref: 'app' };

  it('points records of own domains to the server', async () => {
    const { dns, exposure, log } = setup();
    const app = installation({ http: http('dns', 'shop.example.com', { grantId: 'g1', recordName: 'shop' }) });

    await exposure.applyDns(service(), app, { asAdmin: false }, log);

    expect(dns.removeOwnedRecords).not.toHaveBeenCalled();
    expect(dns.ensureOwnedRecord).toHaveBeenCalledWith(
      'sub',
      'item',
      owner,
      { grantId: 'g1', type: 'A', name: 'shop', content: '203.0.113.5' },
      { userId: 'owner' },
    );
  });

  it('removes records of names that are not used any more', async () => {
    const { dns, exposure, log } = setup();

    dns.listOwnedRecords.mockResolvedValue([{ ownerRef: 'app', name: 'old.example.com' }]);
    await exposure.applyDns(service(), installation({}), { asAdmin: false }, log);

    expect(dns.removeOwnedRecords).toHaveBeenCalledWith('sub', owner);
  });

  it('publishes random addresses and gives back those that are free', async () => {
    const { leases, exposure, log } = setup();

    await exposure.applyDns(
      service({}),
      installation({ http: http('random', 'a.example.net') }),
      { asAdmin: false },
      log,
    );

    expect(leases.releaseLeases).toHaveBeenCalledWith('item', 'app', ['a.example.net']);
    expect(leases.publishLeases).toHaveBeenCalledWith('item', 'app', ['a.example.net'], '203.0.113.5');
    expect(log).toContain('Released old.example.net');
  });

  it('says what is missing for a name', async () => {
    const { access, exposure, log } = setup();
    const app = installation({ http: http('dns', 'shop.example.com', { grantId: 'g1', recordName: 'shop' }) });

    await expect(exposure.applyDns(service({}), app, { asAdmin: false }, log)).rejects.toThrow('need the DNS add-on');
    access.publicIpv4.mockReturnValue('');
    await expect(exposure.applyDns(service(), app, { asAdmin: false }, log)).rejects.toThrow('no public IPv4');
  });

  it('opens public ports only, and those of the ingress', async () => {
    const { network, exposure, log } = setup();
    const ports = {
      api: { mode: 'public', hostPort: 8080, protocol: 'tcp', count: 1 },
      db: { mode: 'localhost', hostPort: 5432, protocol: 'tcp', count: 1 },
    };

    await exposure.applyFirewall(service(), installation({ ports }), log);
    await exposure.applyFirewall(service(), installation({}, { role: 'ingress' }), log);

    const portsOf = (call: number) =>
      network.applyOwnedChange.mock.calls[call][2].addRules.map(({ port }: { port: string }) => port);

    expect(portsOf(0)).toEqual(['8080']);
    expect(portsOf(1)).toEqual(['80', '443']);
    expect(network.applyOwnedChange.mock.calls[0][2].removeRuleRefs).toEqual(['app']);
  });

  it('a refused opening does not fail the change', async () => {
    const { network, exposure, log } = setup();

    network.applyOwnedChange.mockRejectedValue(new Error('locked'));
    await exposure.applyFirewall(service(), installation({}), log);
    network.peekReadiness.mockResolvedValue('unknown');
    await exposure.applyFirewall(service(), installation({}), log);

    expect(log).toEqual([
      'Firewall openings not applied: locked',
      'Network add-on not ready: firewall openings skipped',
    ]);
  });
});
