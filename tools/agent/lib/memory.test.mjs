import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  availableMemoryMb,
  parseCgroup,
  parseMeminfo,
  parseVmStat,
} from './memory.mjs';

test('reads the available memory of Linux', () => {
  assert.equal(
    parseMeminfo('MemTotal: 100 kB\nMemAvailable:    2048000 kB\n'),
    2000,
  );
  assert.equal(parseMeminfo(''), undefined);
});

test('adds up the pages macOS can give away', () => {
  const text = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               1000.
Pages active:                             9000.
Pages inactive:                           2000.
Pages speculative:                         500.
Pages purgeable:                           500.`;

  assert.equal(parseVmStat(text), 62);
  assert.equal(parseVmStat('other'), undefined);
});

test('respects the limit of a container, but not its file cache', () => {
  assert.equal(
    parseCgroup(
      '1073741824\n',
      '536870912',
      'anon 1\ninactive_file 268435456\n',
    ),
    768,
  );
  assert.equal(parseCgroup('max\n', '1', ''), undefined);
});

test('finds a value on this computer', () => {
  assert.ok(availableMemoryMb() > 0);
});
