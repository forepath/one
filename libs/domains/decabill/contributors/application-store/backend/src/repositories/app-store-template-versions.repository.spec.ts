import { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';
import { asTable, queryMock, tableMock } from '../testing/table-mock.testing';

import { AppStoreTemplateVersionsRepository } from './app-store-template-versions.repository';

const tenantId = 'default';

describe('AppStoreTemplateVersionsRepository', () => {
  const setup = (results: Parameters<typeof queryMock>[0] = {}) => {
    const query = queryMock(results);
    const table = tableMock({ createQueryBuilder: jest.fn(() => query) });
    const manager = tableMock({ create: jest.fn((_type, row) => row) });
    const dataSource = { transaction: async (work: (own: unknown) => Promise<void>) => await work(manager) };

    return { query, table, manager, rows: new AppStoreTemplateVersionsRepository(asTable(table), dataSource as never) };
  };

  it('asks nothing without repositories', async () => {
    const { table, rows } = setup();

    await expect(rows.listSummaries([])).resolves.toEqual([]);
    await expect(rows.listIcons([])).resolves.toEqual(new Map());
    expect(table.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('lists versions of the tenant without their files', async () => {
    const { query, rows } = setup();

    await rows.listSummaries(['r1']);

    expect(query.select.mock.calls[0][0]).not.toContain('version.composeYaml');
    expect(query.where).toHaveBeenCalledWith('version.tenant_id = :tenantId', { tenantId });
  });

  it('finds the newest icon of every application', async () => {
    const icons = [
      { repositoryId: 'r1', app: 'shop', iconSvg: 'old' },
      { repositoryId: 'r1', app: 'shop', iconSvg: 'new' },
    ];
    const { rows } = setup({ getMany: jest.fn(async () => icons), getOne: jest.fn(async () => ({ iconSvg: 'new' })) });

    await expect(rows.listIcons(['r1'])).resolves.toEqual(new Map([['r1/shop', 'new']]));
    await expect(rows.findIcon('r1', 'shop')).resolves.toBe('new');
    await expect(setup().rows.findIcon('r1', 'shop')).resolves.toBeNull();
  });

  it('replaces all versions of a repository at once', async () => {
    const { manager, table, rows } = setup();

    await rows.find('r1', 'shop', '1.0.0');
    await rows.replaceAll('r1', [{ app: 'shop', version: '1.0.0' } as never]);

    expect(table.findOne.mock.calls[0][0].where).toEqual({
      repositoryId: 'r1',
      app: 'shop',
      version: '1.0.0',
      tenantId,
    });
    expect(manager.delete).toHaveBeenCalledWith(AppStoreTemplateVersionEntity, { repositoryId: 'r1', tenantId });
    expect(manager.save).toHaveBeenCalledWith({ app: 'shop', version: '1.0.0', repositoryId: 'r1', tenantId });
  });
});
