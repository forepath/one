import { getMetadataArgsStorage, type Repository } from 'typeorm';

import { INTERCONNECT_ENTITIES } from '../entities/interconnect.entities';

import { InterconnectLinksRepository } from './interconnect-links.repository';
import { InterconnectMembersRepository } from './interconnect-members.repository';
import { InterconnectPeeringsRepository } from './interconnect-peerings.repository';
import { InterconnectUlaRepository } from './interconnect-ula.repository';
import { INTERCONNECT_REPOSITORIES } from './interconnect.repositories';

type RepoMock = Record<string, jest.Mock>;

function repoMock(overrides: Partial<RepoMock> = {}): RepoMock {
  return {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn().mockResolvedValue({}),
    save: jest.fn(async (entity) => entity),
    create: jest.fn((entity) => entity),
    ...overrides,
  };
}

describe('interconnect entities and repositories', () => {
  it('maps every table of the migration', () => {
    const tables = getMetadataArgsStorage()
      .tables.filter((table) => (INTERCONNECT_ENTITIES as unknown[]).includes(table.target))
      .map((table) => table.name)
      .sort();

    expect(tables).toEqual([
      'billing_interconnect_bgp_peers',
      'billing_interconnect_changes',
      'billing_interconnect_links',
      'billing_interconnect_members',
      'billing_interconnect_network_uses',
      'billing_interconnect_networks',
      'billing_interconnect_peerings',
      'billing_interconnect_policy_rules',
      'billing_interconnect_subnets',
      'billing_interconnect_summaries',
      'billing_interconnect_ula',
    ]);
    expect(INTERCONNECT_REPOSITORIES).toHaveLength(11);

    const tenantColumns = getMetadataArgsStorage().columns.filter(
      (column) => (INTERCONNECT_ENTITIES as unknown[]).includes(column.target) && column.options.name === 'tenant_id',
    );

    expect(tenantColumns).toHaveLength(11);
  });

  it('scopes lookups by tenant and member on either link side', async () => {
    const repository = repoMock();
    const links = new InterconnectLinksRepository(repository as unknown as Repository<never>);

    await links.findByMemberIds(['m1']);
    await links.findByMemberIds([]);

    expect(repository.find).toHaveBeenCalledTimes(1);
    const where = repository.find.mock.calls[0][0].where;

    expect(where).toHaveLength(2);
    expect(where.every((entry: { tenantId: string }) => entry.tenantId === 'default')).toBe(true);
  });

  it('transitions member status only from the expected states and truncates errors', async () => {
    const repository = repoMock({ update: jest.fn().mockResolvedValue({ affected: 0 }) });
    const members = new InterconnectMembersRepository(repository as unknown as Repository<never>);

    await expect(members.transitionStatus('m1', ['waiting'], 'joining', { error: 'x'.repeat(400) })).resolves.toBe(
      false,
    );
    expect(repository.update.mock.calls[0][0]).toMatchObject({ id: 'm1', tenantId: 'default' });
    expect(repository.update.mock.calls[0][1].error).toHaveLength(300);
  });

  it('accepts a peering invitation once and never looks up malformed token hashes', async () => {
    const repository = repoMock();
    const peerings = new InterconnectPeeringsRepository(repository as unknown as Repository<never>);

    await expect(
      peerings.accept('p1', { networkBId: 'n2', gatewayBMemberId: 'g2', prefixesB: [], acceptedByUserId: 'u2' }),
    ).resolves.toBe(true);
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'p1', tenantId: 'default', status: 'pending' },
      expect.objectContaining({ status: 'active', tokenHash: null }),
    );
    await expect(peerings.findPendingByTokenHash("' OR 1=1")).resolves.toBeNull();
    expect(repository.findOne).not.toHaveBeenCalled();
  });

  it('keeps the first stored ULA prefix', async () => {
    const execute = jest.fn().mockResolvedValue({});
    const qb = { insert: () => qb, into: () => qb, values: () => qb, orIgnore: () => qb, execute };
    const repository = repoMock({
      createQueryBuilder: jest.fn(() => qb),
      findOne: jest.fn().mockResolvedValue({ prefix: 'fd11:2233:4455::/48' }),
    });
    const ula = new InterconnectUlaRepository(repository as unknown as Repository<never>);

    await expect(ula.ensurePrefix('fd99:9999:9999::/48')).resolves.toBe('fd11:2233:4455::/48');
    expect(execute).toHaveBeenCalled();
  });
});
