import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';

import { NotFoundException } from '@nestjs/common';

import { createTestPackage } from '../testing/packages.testing';

import { ConsolePartsService } from './console-parts.service';

describe('ConsolePartsService', () => {
  const checksum = 'a'.repeat(64);
  const waiting = 'b'.repeat(64);
  let folder: string;
  let service: ConsolePartsService;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'console-parts-'));
    mkdirSync(join(folder, 'console/en'), { recursive: true });
    writeFileSync(join(folder, 'console/en/index.js'), 'page');
    writeFileSync(join(folder, 'contributor-manifest.json'), 'list');
    writeFileSync(join(folder, 'index.js'), 'backend');

    const part = { angular: '22.2', languages: ['en'], folder, files: ['console/en/index.js'] };

    service = new ConsolePartsService([
      createTestPackage({ checksum, console: part }),
      createTestPackage({ key: 'waiting', checksum: waiting, state: 'waiting', console: part }),
      createTestPackage({ key: 'plain', checksum: 'c'.repeat(64) }),
    ]);
  });

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('lists the console parts of packages that run', () => {
    expect(service.list()).toEqual([{ key: 'acme', checksum, isOfficial: true }]);
  });

  it('opens the signed list and the files for the browser, and nothing else', async () => {
    await expect(text(service.openFile(checksum, 'console/en/index.js'))).resolves.toBe('page');
    await expect(text(service.openFile(checksum, 'contributor-manifest.json'))).resolves.toBe('list');

    for (const path of ['index.js', 'console/en/../../index.js', '../secret']) {
      expect(() => service.openFile(checksum, path)).toThrow(NotFoundException);
    }

    expect(() => service.openFile(waiting, 'console/en/index.js')).toThrow(NotFoundException);
  });
});
