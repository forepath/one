import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { transform } from './transform';
import { listToolNames } from './transformers';

const workspace = path.resolve(__dirname, '../../..');
const source = path.join(workspace, '.agenstra');

describe('the context of this repository', () => {
  let outputDir: string;

  beforeAll(() => {
    outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agenstra-context-'));
  });

  afterAll(() => {
    fs.rmSync(outputDir, { recursive: true, force: true });
  });

  it.each(listToolNames())('creates the files for %s', (target) => {
    const { success, results } = transform({ source, target, outputDir, dryRun: false });

    expect(success).toBe(true);
    expect(results[0].fileCount).toBeGreaterThan(0);
  });

  it('contains every rule and skill for Cursor', () => {
    const count = (folder: string): number =>
      fs.readdirSync(path.join(source, folder)).filter((file) => file.endsWith('.mdc')).length;
    const { results } = transform({ source, target: 'cursor', outputDir, dryRun: false });
    const rules = fs.readdirSync(path.join(outputDir, '.cursor', 'rules'));

    expect(rules.length).toBeGreaterThanOrEqual(count('rules'));
    expect(results[0].fileCount).toBeGreaterThanOrEqual(count('rules') + count('skills'));
  });

  it('gives every rule a name, a description and a scope', () => {
    for (const file of fs.readdirSync(path.join(source, 'rules'))) {
      const text = fs.readFileSync(path.join(source, 'rules', file), 'utf8');

      expect(text).toMatch(new RegExp(`^id: ${file.replace('.mdc', '')}$`, 'm'));
      expect(text).toMatch(/^name: .+$/m);
      expect(text).toMatch(/^description: .+$/m);
      expect(text).toMatch(/^alwaysApply: (true|false)$/m);
    }
  });
});
