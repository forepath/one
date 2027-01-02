import { BackupEventsService } from './backup-events.service';

describe('BackupEventsService', () => {
  const run = {
    id: 'run-1',
    userId: 'user-1',
    subscriptionId: 'sub-1',
    subscriptionItemId: 'item-1',
    serviceName: 'srv',
    planId: 'plan-1',
    planName: 'Nightly',
    kind: 'backup',
    mode: 'incremental',
    status: 'failed',
    bytesTotal: '10',
    bytesAdded: null,
    error: 'target_missing',
  };

  function build() {
    const events = { publish: jest.fn() };
    const auditLog = { log: jest.fn() };
    const languages = { getLanguage: jest.fn(async () => 'de') };

    return {
      events,
      auditLog,
      languages,
      service: new BackupEventsService(events as never, auditLog as never, languages as never),
    };
  }

  it('reports a failed backup with the reason in the language of the customer', async () => {
    const { service, events } = build();

    await service.runFinished(run as never, 'Box');

    expect(events.publish).toHaveBeenCalledWith(
      'backup.failed',
      expect.objectContaining({ backupId: 'run-1', targetName: 'Box', bytesTotal: 10, errorCode: 'target_missing' }),
      'user-1',
      {
        userId: 'user-1',
        context: { serviceName: 'srv', planName: 'Nightly', reason: 'Es ist kein Backup-Ziel vorhanden.' },
      },
    );
  });

  it('sends no email about safety backups and successes', async () => {
    const { service, events } = build();

    await service.runFinished({ ...run, kind: 'safety' } as never, null);
    await service.runFinished({ ...run, status: 'warning', error: null } as never, null);

    expect(events.publish.mock.calls.map(([type, , , email]) => [type, email])).toEqual([
      ['backup.failed', undefined],
      ['backup.completed', undefined],
    ]);
  });

  it('reports a failed backup also when the email cannot be written', async () => {
    const { service, events, languages } = build();

    languages.getLanguage.mockRejectedValue(new Error('no database'));
    await service.runFinished(run as never, null);

    expect(events.publish).toHaveBeenCalledWith('backup.failed', expect.anything(), 'user-1', undefined);
  });

  it('reports an overdue plan with its last backup', () => {
    const { service, events } = build();
    const plan = { id: 'plan-1', userId: 'user-1', name: 'Nightly', subscriptionId: 's', subscriptionItemId: 'i' };
    const last = new Date('2026-12-01T00:00:00Z');

    service.reportOverdue(plan as never, 'srv', last);
    service.reportOverdue(plan as never, 'srv', null);

    expect(events.publish.mock.calls.map(([, data, , email]) => [data.lastSuccessAt, email.context])).toEqual([
      ['2026-12-01T00:00:00.000Z', { serviceName: 'srv', planName: 'Nightly', lastSuccessAt: last }],
      [null, { serviceName: 'srv', planName: 'Nightly' }],
    ]);
  });

  it('goes on when an event cannot be sent', () => {
    const { service, events } = build();

    events.publish.mockImplementation(() => {
      throw new Error('queue');
    });
    expect(() =>
      service.targetMissing('user-1', { subscriptionId: 's', itemId: 'i', serviceName: 'srv' }),
    ).not.toThrow();
  });

  it('writes down who changed what', async () => {
    const { service, events, auditLog } = build();

    await service.record(
      'user-1',
      { asAdmin: true, actorUserId: 'admin-1' },
      { resourceType: 'plan', action: 'update', resourceId: 'plan-1', itemId: 'item-1', context: { name: 'Nightly' } },
    );

    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'backups.plan.update',
        message: 'Backups: update plan plan-1',
        correlationId: 'backups:item-1',
        context: expect.objectContaining({ name: 'Nightly', actorUserId: 'admin-1', asAdmin: true }),
      }),
    );
    expect(events.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      {
        itemId: 'item-1',
        addonKey: 'backup-manager',
        moduleKey: 'backup-manager',
        action: 'update',
        resourceType: 'plan',
        resourceId: 'plan-1',
      },
      'user-1',
    );
  });
});
