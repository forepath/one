import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compactUserData, encodeUserData, toSelfExtractingScript } from './cloud-input.utils';

const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 it's me";

describe('self-extracting user data', () => {
  let directory: string;
  /** Runs the generated script with its system paths moved into a temporary directory. */
  const execute = (script: string) =>
    spawnSync('bash', [], {
      input: script.replaceAll('/run/', `${directory}/run-`).replaceAll('/root/', `${directory}/`),
      encoding: 'utf8',
    });

  beforeEach(() => (directory = mkdtempSync(join(tmpdir(), 'user-data-'))));
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  it('runs the script unchanged with its interpreter, umask and exit code and leaves nothing behind', () => {
    const script = `#!/bin/bash -e\n# Müller €\necho "quotes ' \\" \\$HOME USER_DATA"\numask\ncat <<'USER_DATA'\ninner\nUSER_DATA\n(exit 7)\necho never\n`;
    const plain = spawnSync('bash', ['-e'], { input: script, encoding: 'utf8' });
    const packed = execute(toSelfExtractingScript(script)!);

    expect(packed.stdout).toBe(plain.stdout);
    expect(packed.stdout).toContain('inner');
    expect(packed.status).toBe(7);
    expect(readdirSync(directory)).toEqual([]);
  });

  it('adds the root key once', () => {
    const packed = toSelfExtractingScript('#!/bin/sh\ntrue\n', KEY)!;

    expect(execute(packed).status).toBe(0);
    expect(execute(packed).status).toBe(0);
    expect(readFileSync(join(directory, '.ssh/authorized_keys'), 'utf8')).toBe(`${KEY}\n`);
  });

  it('refuses keys with line breaks and packs only scripts', () => {
    expect(() => toSelfExtractingScript('#!/bin/sh\n', 'ssh-ed25519 AAAA x\nrm -rf /')).toThrow('Invalid SSH');
    expect(toSelfExtractingScript('#cloud-config\n')).toBeUndefined();
  });

  it('fails when the content is damaged', () => {
    const packed = toSelfExtractingScript('#!/bin/sh\necho ran\n')!.replace(/\nH4sI.{12}/, '\nH4sIAAAAAAAAAAAA');
    const result = execute(packed);

    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain('ran');
  });
});

describe('compactUserData', () => {
  const script = `#!/bin/bash\n${'echo line\n'.repeat(9_000)}`;

  it('takes the first format that fits', () => {
    expect(compactUserData('#!/bin/sh\n', 100)).toBe('#!/bin/sh\n');
    expect(compactUserData(script, 32_768)).toMatch(/^Content-Type: multipart/);
    expect(compactUserData(script, 32_768, ['plain', 'self-extracting'])).toBe(toSelfExtractingScript(script));
    expect(compactUserData(script, 200_000, ['self-extracting'])).toBe(toSelfExtractingScript(script));
  });

  it('leaves content too large that no format can shrink, for the check of the caller', () => {
    const large = `#!/bin/bash\n# ${randomBytes(40_000).toString('base64')}\n`;
    const config = `#cloud-config\n# ${'x'.repeat(40_000)}\n`;

    expect(compactUserData(large, 32_768).length).toBeGreaterThan(32_768);
    expect(compactUserData(config, 32_768, ['plain', 'self-extracting'])).toBe(config);
    expect(() => encodeUserData(large, KEY, 'Vultr', { raw: 32_768 })).toThrow('32768');
  });
});
