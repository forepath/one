import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { RuleTester } from '@typescript-eslint/rule-tester';
import type { RuleTesterConfig } from '@typescript-eslint/rule-tester';

import { rule, RULE_NAME } from './angular-component-files';

// The rule checks the files next to the linted component, so the fixtures live on disk.
const root = mkdtempSync(join(tmpdir(), 'angular-component-files-'));

function fixture(folder: string, files: Record<string, string>): string {
  const dir = join(root, folder);

  mkdirSync(dir, { recursive: true });

  for (const [file, content] of Object.entries(files)) {
    writeFileSync(join(dir, file), content);
  }

  return dir;
}

const complete = fixture('complete', {
  'complete.component.html': '<p>complete</p>\n',
  'complete.component.scss': ':host { display: block; }\n',
});
const templateOnly = fixture('template-only', { 'template-only.component.html': '<p>x</p>\n' });
const empty = fixture('empty', {
  'empty.component.html': '  \n<!-- nothing -->\n',
  'empty.component.scss': '// comment only\n/* block */\n',
});
const orphan = fixture('orphan', {
  'orphan.component.html': '<p>x</p>\n',
  'orphan.component.scss': '.a { color: red; }\n',
  'orphan.component.css': '.a { color: red; }\n',
});
const bare = fixture('bare', {});
const shared = fixture('shared', { 'shared.component.html': '<p>x</p>\n', 'section.scss': '.a { color: red; }\n' });
const componentImport = "import { Component } from '@angular/core';\n";

function component(metadata: string, className = 'TestComponent'): string {
  return `${componentImport}@Component({ selector: 'test', ${metadata} })\nexport class ${className} {}\n`;
}

afterAll(() => rmSync(root, { recursive: true, force: true }));

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
  },
} as RuleTesterConfig);

ruleTester.run(RULE_NAME, rule, {
  valid: [
    {
      filename: join(complete, 'complete.component.ts'),
      code: component("templateUrl: './complete.component.html', styleUrl: './complete.component.scss'"),
    },
    {
      filename: join(templateOnly, 'template-only.component.ts'),
      code: component("templateUrl: './template-only.component.html'"),
    },
    { filename: join(bare, 'bare.component.ts'), code: component("template: ''") },
    { filename: join(bare, 'bare.component.ts'), code: component('template: ``') },
    // Specs and stories host components may keep inline templates.
    { filename: join(bare, 'bare.component.spec.ts'), code: component("template: '<p>host</p>'") },
    { filename: join(bare, 'bare.stories.ts'), code: component("template: '<p>host</p>', styles: ['p {}']") },
    // Only decorators bound to Component from @angular/core are checked.
    {
      filename: join(bare, 'bare.component.ts'),
      code: "import { Component } from 'other';\n@Component({ template: '<p>x</p>' })\nexport class X {}\n",
    },
    { filename: join(bare, 'helper.ts'), code: 'export const value = 1;\n' },
  ],
  invalid: [
    {
      filename: join(bare, 'bare.component.ts'),
      code: component("template: '<p>inline</p>'"),
      errors: [{ messageId: 'inlineTemplate' }],
    },
    {
      filename: join(bare, 'bare.component.ts'),
      code: component("template: '', styles: [':host { display: block; }']"),
      errors: [{ messageId: 'inlineStyles' }],
    },
    {
      filename: join(bare, 'bare.component.ts'),
      code: component('selectorless: true'),
      errors: [{ messageId: 'missingTemplate' }],
    },
    {
      filename: join(bare, 'bare.component.ts'),
      code: component("templateUrl: './bare.component.html'"),
      errors: [{ messageId: 'missingFile' }],
    },
    {
      filename: join(empty, 'empty.component.ts'),
      code: component("templateUrl: './empty.component.html', styleUrl: './empty.component.scss'"),
      errors: [{ messageId: 'emptyFile' }, { messageId: 'emptyFile' }],
    },
    {
      filename: join(orphan, 'orphan.component.ts'),
      code: component("template: ''"),
      errors: [{ messageId: 'unreferencedFile' }, { messageId: 'unreferencedFile' }, { messageId: 'unreferencedFile' }],
    },
    {
      filename: join(shared, 'shared.component.ts'),
      code: component("templateUrl: './shared.component.html', styleUrl: './section.scss'"),
      errors: [{ messageId: 'styleUrl' }],
    },
    {
      filename: join(shared, 'shared.component.ts'),
      code: component("templateUrl: './shared.component.html', styleUrls: ['./section.scss']"),
      errors: [{ messageId: 'styleUrls' }],
    },
    {
      filename: join(complete, 'complete.component.ts'),
      code: component("templateUrl: 'complete.component.html', styleUrls: ['./complete.component.scss']"),
      output: component("templateUrl: './complete.component.html', styleUrl: './complete.component.scss'"),
      errors: [{ messageId: 'templateUrl' }, { messageId: 'styleUrls' }],
    },
    {
      filename: join(complete, 'complete.component.ts'),
      code: component("templateUrl: './complete.component.html', styleUrl: './complete.component.css'"),
      errors: [{ messageId: 'unreferencedFile' }, { messageId: 'styleUrl' }],
    },
    {
      filename: join(complete, 'complete.component.ts'),
      code: component("template: '<p>x</p>', templateUrl: './complete.component.html'"),
      errors: [{ messageId: 'unreferencedFile' }, { messageId: 'inlineTemplate' }],
    },
    {
      filename: join(bare, 'helper.ts'),
      code: component("template: ''"),
      errors: [{ messageId: 'fileName' }],
    },
    {
      filename: join(bare, 'bare.component.ts'),
      code: "import { Component as Cmp } from '@angular/core';\n@Cmp({ template: '<p>x</p>' })\nexport class X {}\n",
      errors: [{ messageId: 'inlineTemplate' }],
    },
  ],
});
