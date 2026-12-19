import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException } from '@nestjs/common';

import { AdminSigningKeysController } from './admin-signing-keys.controller';

describe('AdminSigningKeysController', () => {
  const repository = { list: jest.fn().mockResolvedValue({ items: [], total: 0 }), findTenantCas: jest.fn() };
  const controller = new AdminSigningKeysController({} as never, repository as never);

  beforeEach(() => repository.list.mockClear());

  it('passes a trimmed, length-capped search and the filters to the repository', async () => {
    await runWithTenantId('t1', () =>
      controller.list('signer', undefined, undefined, '500', '10', `  ${'x'.repeat(250)}  `),
    );

    expect(repository.list).toHaveBeenCalledWith('t1', { kind: 'signer', search: 'x'.repeat(200) }, 200, 10);
  });

  it('omits an empty search', async () => {
    await runWithTenantId('t1', () => controller.list(undefined, undefined, undefined, undefined, undefined, '   '));

    expect(repository.list).toHaveBeenCalledWith('t1', {}, 50, 0);
  });

  it('rejects unknown filters', async () => {
    await expect(controller.list('nope')).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined, 'nobody')).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined, undefined, 'not-a-uuid')).rejects.toThrow(BadRequestException);
  });
});
