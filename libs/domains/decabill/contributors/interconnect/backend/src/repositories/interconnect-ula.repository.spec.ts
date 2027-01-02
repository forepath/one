import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectUlaRepository } from './interconnect-ula.repository';

describe('InterconnectUlaRepository', () => {
  it('keeps the first stored ULA prefix', async () => {
    const execute = jest.fn().mockResolvedValue({});
    const qb = { insert: () => qb, into: () => qb, values: () => qb, orIgnore: () => qb, execute };
    const table = tableMock({
      createQueryBuilder: jest.fn(() => qb),
      findOne: jest.fn().mockResolvedValue({ prefix: 'fd11:2233:4455::/48' }),
    });
    const ula = new InterconnectUlaRepository(asTable(table));

    await expect(ula.ensurePrefix('fd99:9999:9999::/48')).resolves.toBe('fd11:2233:4455::/48');
    expect(execute).toHaveBeenCalled();
  });
});
