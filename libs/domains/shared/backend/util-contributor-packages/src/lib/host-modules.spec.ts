import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { transpileModule, ModuleKind, ScriptTarget } from 'typescript';

/** Jest has its own way to load modules, so the real one of Node.js is checked in a process of its own. */
describe('shareHostModules', () => {
  let root: string;

  const write = (path: string, content: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const run = (script: string): unknown => {
    write(
      'run.js',
      `const { shareHostModules } = require('./host-modules.js');
       const token = { host: true };
       const stop = shareHostModules({
         modules: { '@host/api': { token } },
         packages: ['@nestjs/', 'typeorm'],
         appRoot: __dirname + '/app',
         pluginPath: __dirname + '/plugins',
       });
       ${script}`,
    );

    return JSON.parse(execFileSync(process.execPath, [join(root, 'run.js')], { encoding: 'utf8' }));
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'host-modules-'));
    write(
      'host-modules.js',
      transpileModule(readFileSync(join(__dirname, 'host-modules.ts'), 'utf8'), {
        compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
      }).outputText,
    );
    write('app/package.json', '{}');
    write('app/node_modules/@nestjs/common/index.js', "module.exports = { from: 'app' };");
    write('plugins/node_modules/@nestjs/common/index.js', "module.exports = { from: 'package' };");
    write('plugins/node_modules/own/index.js', "module.exports = 'own';");
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('gives CommonJS packages the copies of the application', () => {
    write(
      'plugins/acme/index.js',
      `exports.token = require('@host/api').token;
       exports.nest = require('@nestjs/common').from;
       exports.own = require('own');`,
    );

    expect(
      run(`const acme = require('./plugins/acme');
           console.log(JSON.stringify([acme.token === token, acme.nest, acme.own]));`),
    ).toEqual([true, 'app', 'own']);
  });

  it('gives ES modules the copies of the application', () => {
    write(
      'plugins/acme/index.mjs',
      `import { token } from '@host/api';
       import nest from '@nestjs/common';
       export const result = { token, nest: nest.from };`,
    );

    expect(
      run(`const { result } = require('./plugins/acme/index.mjs');
           console.log(JSON.stringify([result.token === token, result.nest]));`),
    ).toEqual([true, 'app']);
  });

  it('does not change the application itself, and can be taken back', () => {
    write('plugins/acme/index.js', "exports.nest = require('@nestjs/common').from;");

    expect(
      run(`let own = 'missing';
           try { require('@host/api'); own = 'found'; } catch {}
           stop();
           console.log(JSON.stringify([own, require('./plugins/acme').nest]));`),
    ).toEqual(['missing', 'package']);
  });
});
