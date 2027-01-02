import { Readable } from 'node:stream';

import { type INestApplication, Module, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { ConsolePartsService } from '../services/console-parts.service';

import { ConsolePartsController } from './console-parts.controller';

describe('ConsolePartsController', () => {
  const openFile = jest.fn((_checksum: string, path: string) => {
    if (!path.startsWith('console/')) throw new NotFoundException();

    return Readable.from(['page']);
  });
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    @Module({
      controllers: [ConsolePartsController],
      providers: [{ provide: ConsolePartsService, useValue: { list: () => [{ key: 'acme' }], openFile } }],
    })
    class TestModule {}

    app = (await Test.createTestingModule({ imports: [TestModule] }).compile()).createNestApplication();
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/console-parts`;
  });

  afterAll(() => app.close());

  it('lists the parts', async () => {
    await expect((await fetch(url)).json()).resolves.toEqual([{ key: 'acme' }]);
  });

  it('sends files as downloads that stay valid', async () => {
    const response = await fetch(`${url}/abc/console/en/index.js`);

    await expect(response.text()).resolves.toBe('page');
    expect(openFile).toHaveBeenCalledWith('abc', 'console/en/index.js');
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(response.headers.get('content-disposition')).toBe('attachment');
    expect(response.headers.get('cache-control')).toContain('immutable');
    expect((await fetch(`${url}/abc/index.js`)).status).toBe(404);
  });
});
