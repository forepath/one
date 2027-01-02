import { AppStoreReportsService } from './app-store-reports.service';

const installation = (more: object = {}) =>
  ({
    id: 'app',
    subscriptionId: 'sub',
    subscriptionItemId: 'item',
    swarmId: null,
    userId: 'user',
    repositoryId: 'repo',
    app: 'shop',
    name: 'one',
    version: '1.0.0',
    ...more,
  }) as never;

describe('AppStoreReportsService', () => {
  const setup = () => {
    const access = {
      assertService: jest.fn(async () => ({ item: { id: 'item', hostname: 'web' } })),
      serviceFqdn: jest.fn(async () => 'web.example.net'),
    };
    const catalog = { getApp: jest.fn(async () => ({ title: { en: 'Shop' } })) };
    const events = { installation: jest.fn() };
    const auditLog = { log: jest.fn(async () => undefined) };
    const host = { publish: jest.fn() };

    return {
      access,
      catalog,
      events,
      auditLog,
      host,
      reports: new AppStoreReportsService(
        access as never,
        catalog as never,
        events as never,
        auditLog as never,
        host as never,
      ),
    };
  };

  it('tells a failure with an email that has names', async () => {
    const { events, reports } = setup();
    const failure = { operation: 'update' as const, errorMessage: 'x' };

    await reports.failed(installation(), failure);

    expect(events.installation).toHaveBeenCalledWith('app_installation.failed', expect.anything(), failure, {
      userId: 'user',
      context: expect.objectContaining({
        appTitle: 'Shop',
        installationName: 'one',
        serviceName: 'web.example.net',
      }),
    });
  });

  it('names the swarm and everything that failed with it', async () => {
    const { events, reports } = setup();

    await reports.failed(
      installation({ swarmId: 'swarm', subscriptionId: null, subscriptionItemId: null }),
      { operation: 'status', errorMessage: null } as never,
      { swarmName: 'Cluster', others: [installation({ name: 'two' })] },
    );

    expect(events.installation.mock.calls[0][3].context).toMatchObject({
      installationName: 'one, two',
      serviceName: 'Cluster',
      inSwarm: true,
      hasProblem: true,
    });
  });

  it('tells it also when the names cannot be read', async () => {
    const { access, catalog, events, reports } = setup();

    access.assertService.mockRejectedValue(new Error('gone'));
    catalog.getApp.mockRejectedValue(new Error('gone'));
    await reports.failed(installation(), { operation: 'install', errorMessage: 'x' } as never);

    expect(events.installation.mock.calls[0][3].context).toMatchObject({ appTitle: 'shop', serviceName: 'item' });
  });

  it('keeps every change in the audit trail, and announces only successful ones', async () => {
    const { auditLog, host, reports } = setup();
    const operation = { kind: 'update', actorUserId: 'staff', asAdmin: true } as const;

    await reports.audit(installation(), operation, 'info');
    await reports.audit(installation(), operation, 'warn', 'no space');

    expect(auditLog.log.mock.calls).toEqual([
      [expect.objectContaining({ process: 'application_store.installation.update', level: 'info', userId: 'user' })],
      [
        expect.objectContaining({
          message: 'Application Store: update shop 1.0.0 as one failed: no space',
          context: expect.objectContaining({ status: 'failed', actorUserId: 'staff', asAdmin: true }),
        }),
      ],
    ]);
    expect(host.publish).toHaveBeenCalledTimes(1);
  });

  it('never fails a change', async () => {
    const { auditLog, reports } = setup();

    auditLog.log.mockRejectedValue(new Error('down'));

    await expect(
      reports.audit(installation(), { kind: 'install', actorUserId: null, asAdmin: false }, 'info'),
    ).resolves.toBeUndefined();
  });
});
