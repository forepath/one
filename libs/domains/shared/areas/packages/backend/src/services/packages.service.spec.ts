import type { PackageConfirmations } from '@forepath/shared/backend/util-contributor-packages';
import { NotFoundException } from '@nestjs/common';

import { createTestPackage } from '../testing/packages.testing';

import { PackagesService } from './packages.service';

describe('PackagesService', () => {
  const NEW = 'b'.repeat(64);
  const OLD = 'c'.repeat(64);
  const confirmed = new Set<string>();
  const add = jest.fn(async (checksum: string) => void confirmed.add(checksum));
  const service = new PackagesService(
    [
      createTestPackage(),
      createTestPackage({ name: 'new', state: 'waiting', official: false, unconfirmed: true, checksum: NEW }),
      createTestPackage({ name: 'old', official: false, unconfirmed: true, checksum: OLD }),
      createTestPackage({ name: 'missing', state: 'failed', checksum: undefined, reason: 'not found' }),
    ],
    { list: async () => confirmed, add } as unknown as PackageConfirmations,
  );

  beforeEach(() => {
    confirmed.clear();
    add.mockClear();
  });

  it('says what an administrator has to look at', async () => {
    await expect(service.list()).resolves.toMatchObject([
      { name: '@decabill/acme', isOfficial: true, needsConfirmation: false },
      { name: 'new', isOfficial: false, needsConfirmation: true, isRestartNeeded: false },
      { name: 'old', state: 'loaded', needsConfirmation: true },
      { name: 'missing', needsConfirmation: false, checksum: null, problem: 'not found' },
    ]);
  });

  it('loads a confirmed package only with the next start', async () => {
    await expect(service.confirm(NEW, 'user-1')).resolves.toMatchObject({ name: 'new' });
    await service.confirm(OLD);

    expect(add).toHaveBeenCalledWith(NEW, 'user-1');
    await expect(service.list()).resolves.toMatchObject([
      {},
      { state: 'waiting', needsConfirmation: false, isRestartNeeded: true },
      { state: 'loaded', needsConfirmation: false, isRestartNeeded: false },
      {},
    ]);
  });

  it('confirms nothing else', async () => {
    for (const checksum of ['a'.repeat(64), 'd'.repeat(64)]) {
      await expect(service.confirm(checksum)).rejects.toBeInstanceOf(NotFoundException);
    }

    expect(add).not.toHaveBeenCalled();
  });
});
