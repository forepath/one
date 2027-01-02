import { Controller, type INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';

import { PACKAGES_ACCESS } from '../constants/packages.tokens';
import { PackagesGuard } from '../guards/packages.guard';
import { PackagesService } from '../services/packages.service';
import { createTestPackage } from '../testing/packages.testing';

import { PackagesController } from './packages.controller';

describe('PackagesController', () => {
  const checksum = 'a'.repeat(64);
  const access = {
    isAllowed: ({ headers }: Request) => headers['x-admin'] === 'yes',
    userIdOf: () => 'user-1',
    nameOf: async () => 'Jane',
    record: jest.fn(async () => undefined),
  };
  const packages = { list: jest.fn(async () => []), confirm: jest.fn(async () => createTestPackage()) };
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    Controller('admin/packages')(PackagesController);

    @Module({
      controllers: [PackagesController],
      providers: [
        PackagesGuard,
        { provide: PACKAGES_ACCESS, useValue: access },
        { provide: PackagesService, useValue: packages },
      ],
    })
    class TestModule {}

    app = (await Test.createTestingModule({ imports: [TestModule] }).compile()).createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/admin/packages`;
  });

  afterAll(() => app.close());

  beforeEach(() => jest.clearAllMocks());

  const call = async (path: string, body?: object, isAdmin = true): Promise<number> =>
    (
      await fetch(`${url}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', ...(isAdmin ? { 'x-admin': 'yes' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    ).status;

  it('refuses everyone without the right, on every route', async () => {
    await expect(call('', undefined, false)).resolves.toBe(403);
    await expect(call('/confirmations', { checksum }, false)).resolves.toBe(403);
    expect(packages.list).not.toHaveBeenCalled();
    expect(packages.confirm).not.toHaveBeenCalled();
  });

  it('lists the packages', async () => {
    await expect(call('')).resolves.toBe(200);
  });

  it('keeps who has confirmed a package', async () => {
    await expect(call('/confirmations', { checksum })).resolves.toBe(204);
    expect(packages.confirm).toHaveBeenCalledWith(checksum, 'user-1');
    expect(access.record).toHaveBeenCalledWith(createTestPackage(), expect.anything());
  });

  it('refuses anything but a checksum', async () => {
    await expect(call('/confirmations', { checksum: 'all' })).resolves.toBe(400);
  });
});
