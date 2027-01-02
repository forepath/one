import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectPolicyRulesRepository } from './interconnect-policy-rules.repository';

describe('InterconnectPolicyRulesRepository', () => {
  const rule = {
    action: 'accept' as const,
    protocol: 'any' as const,
    portFrom: null,
    portTo: null,
    sourceType: 'any' as const,
    sourceRef: null,
    destinationType: 'any' as const,
    destinationRef: null,
    comment: '',
  };

  it('replaces all rules at once and keeps their order', async () => {
    const table = tableMock();
    const manager = {
      transaction: jest.fn(async (run: (manager: object) => unknown) => await run({ getRepository: () => table })),
    };
    const rules = new InterconnectPolicyRulesRepository(asTable({ ...table, manager: manager as never }));

    await rules.replaceForNetwork('n1', [rule, { ...rule, action: 'drop' }] as never);

    expect(table.delete).toHaveBeenCalledWith({ networkId: 'n1', tenantId: 'default' });
    expect(table.save.mock.calls[0][0]).toMatchObject([
      { position: 0, action: 'accept', tenantId: 'default' },
      { position: 1, action: 'drop', tenantId: 'default' },
    ]);

    await expect(rules.replaceForNetwork('n1', [])).resolves.toEqual([]);
    expect(table.save).toHaveBeenCalledTimes(1);
  });

  it('removes rules from and to something that is gone', async () => {
    const table = tableMock();

    await new InterconnectPolicyRulesRepository(asTable(table)).deleteByRef('n1', 'm1');

    expect(table.delete.mock.calls.map(([where]) => where)).toEqual([
      { networkId: 'n1', tenantId: 'default', sourceRef: 'm1' },
      { networkId: 'n1', tenantId: 'default', destinationRef: 'm1' },
    ]);
  });
});
