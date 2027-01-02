import { BackupTargetEntity } from '../entities/backup-target.entity';
import { asTable, tableMock } from '../testing/backup-repository.testing';

import { BackupTargetsRepository } from './backup-targets.repository';

describe('BackupTargetsRepository', () => {
  it('pins host keys only for the tested server, and never over stored ones', async () => {
    const table = tableMock();

    await expect(
      new BackupTargetsRepository(asTable(table)).pinHostKeys('t', { host: 'h', port: 2222 }, ['key']),
    ).resolves.toBe(true);

    const conditions = table.builder['andWhere'].mock.calls.map(([condition]) => condition as string);

    expect(conditions).toEqual([
      expect.stringContaining(`LOWER(config->>'host') = LOWER(:host)`),
      expect.stringContaining(`IN ('[]', 'null')`),
    ]);
    expect(table.builder['setParameters']).toHaveBeenCalledWith({
      id: 't',
      tenantId: 'default',
      host: 'h',
      port: '2222',
      hostKeys: '["key"]',
    });
  });

  it('has one default per customer', async () => {
    const update = jest.fn();
    const manager = { transaction: async (run: (tx: object) => Promise<void>) => await run({ update }) };

    await new BackupTargetsRepository(asTable(tableMock({ manager } as never))).setDefault('user-1', 't');

    expect(update.mock.calls).toEqual([
      [BackupTargetEntity, { userId: 'user-1', tenantId: 'default', isDefault: true }, { isDefault: false }],
      [BackupTargetEntity, { id: 't', userId: 'user-1', tenantId: 'default' }, { isDefault: true }],
    ]);
  });

  it('only sees targets of the tenant', async () => {
    const table = tableMock();
    const targets = new BackupTargetsRepository(asTable(table));

    await targets.listAll();
    await targets.listByUser('user-1');
    await targets.findById('t');
    await targets.findDefault('user-1');
    await expect(targets.listByIds([])).resolves.toEqual([]);

    expect(table.find).toHaveBeenCalledTimes(2);

    for (const call of [...table.find.mock.calls, ...table.findOne.mock.calls]) {
      expect(call[0].where.tenantId).toBe('default');
    }
  });
});
