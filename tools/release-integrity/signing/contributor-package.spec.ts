import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { checkContributorPackage, generateReleaseKeyPair } from '@forepath/shared/shared/util-release-signing';
import { buildSync } from 'esbuild';

import { packContributor, signContributor } from './contributor-package';

describe('contributor packages', () => {
  const keys = generateReleaseKeyPair();
  let root: string;
  const write = (path: string, content: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const pack = (): Promise<void> =>
    packContributor({
      from: join(root, 'built'),
      description: join(root, 'contributor.json'),
      out: join(root, 'package'),
      version: '1.2.3',
    });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'contributor-package-'));
    write(
      'built/package.json',
      JSON.stringify({ name: '@decabill/acme', license: 'MIT', main: './src/index.js', dependencies: { helper: '1' } }),
    );
    write(
      'built/src/index.js',
      `const host = require('@forepath/decabill/backend/util-contributor-host');
       const { Injectable } = require('@nestjs/common');
       class CreateAcme {}
       exports.default = { host, Injectable, CreateAcme, help: require('helper') };`,
    );
    write('built/node_modules/helper/index.js', "module.exports = 'helps';");
    write('built/LICENSE', 'MIT');
    write('contributor.json', JSON.stringify({ key: 'acme', displayName: 'Acme', hostApi: { decabill: 1 } }));
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('contain their dependencies, but not what the application has', async () => {
    await pack();

    const code = readFileSync(join(root, 'package/index.js'), 'utf8');
    const info = JSON.parse(readFileSync(join(root, 'package/package.json'), 'utf8'));

    expect(code).toContain('helps');
    expect(code).toContain('require("@forepath/decabill/backend/util-contributor-host")');
    expect(code).toContain('require("@nestjs/common")');
    expect(info).toEqual({
      name: '@decabill/acme',
      version: '1.2.3',
      license: 'MIT',
      type: 'commonjs',
      main: 'index.js',
    });
    await expect(pack()).rejects.toThrow('exists already');
  });

  it('contain the pages for the console in every language, without the modules of the console', async () => {
    write('console/package.json', JSON.stringify({ name: '@decabill/acme-console', module: 'esm2022/acme.js' }));
    write('console/esm2022/acme.js', "export * from './index';");
    write('console/esm2022/index.js', "export { default } from './acme.contributor-ui.js';");
    write(
      'console/esm2022/acme.contributor-ui.js',
      `import { signal } from '@angular/core';
       export default { name: signal($localize\`:@@acme-name:Backup\`), load: () => import('./page.js') };`,
    );
    write('console/esm2022/page.js', "export const page = 'the page';");
    write(
      'console/src/i18n/messages.de.xlf',
      `<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2"><file source-language="en" target-language="de" datatype="plaintext" original="x"><body>
       <trans-unit id="acme-name" datatype="html"><source>Backup</source><target>Sicherung</target></trans-unit>
       </body></file></xliff>`,
    );

    // Angular's tools are modern modules that Jest cannot load, so this runs the command itself
    const command = join(__dirname, '../../../tmp/release-integrity/contributor-package.spec.cjs');
    const folders = { from: 'built', console: 'console', description: 'contributor.json', out: 'package' };
    const options = Object.entries(folders).flatMap(([name, path]) => [`--${name}`, join(root, path)]);

    buildSync({
      entryPoints: [join(__dirname, 'contributor-cli.ts')],
      outfile: command,
      bundle: true,
      platform: 'node',
      external: ['esbuild', '@babel/core', '@angular/*'],
    });
    execFileSync(process.execPath, [command, 'create', ...options, '--version', '1.2.3']);

    const read = (path: string): string => readFileSync(join(root, 'package', path), 'utf8');

    expect(read('console/en/index.js')).toContain('Backup');
    expect(read('console/de/index.js')).toContain('Sicherung');
    expect(read('console/de/index.js')).toContain('this console does not offer');
    expect(JSON.parse(read('contributor-manifest.json')).console).toEqual({
      angular: expect.stringMatching(/^\d+\.\d+$/),
      languages: ['de', 'en'],
    });
  });

  it('are accepted by the application after they were signed, until a file changes', async () => {
    await pack();

    const statusOf = async () => (await checkContributorPackage(join(root, 'package'), [keys.publicKeyPem])).status;

    await expect(statusOf()).resolves.toBe('unsigned');
    expect(() => signContributor(join(root, 'package'), undefined)).toThrow('CONTRIBUTOR_SIGNING_KEY');
    expect(signContributor(join(root, 'package'), keys.privateKeyPem)).toBe(keys.keyId);
    await expect(statusOf()).resolves.toBe('signed');

    write('package/index.js', 'changed');
    await expect(statusOf()).resolves.toBe('changed');
  });
});
