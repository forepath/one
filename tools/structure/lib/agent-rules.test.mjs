import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import agentRules from './agent-rules.cjs';

const { checkAgentRules, findUnknownNames, withGeneratedParts } = agentRules;
const known = {
  workspace: process.cwd(),
  names: {
    rules: new Set(['areas', 'nestjs']),
    skills: new Set(['add-job']),
    commands: new Set(['impact']),
    agents: new Set(),
    subagents: new Set(),
  },
  generators: new Set(['area']),
  targets: (project) =>
    project === 'structure' ? new Set(['check']) : undefined,
};

function createWorkspace(files) {
  const workspace = mkdtempSync(join(tmpdir(), 'agent-rules-'));
  const all = {
    'tools/code/generators.json': '{"generators":{"area":{}}}',
    ...files,
  };

  for (const [file, content] of Object.entries(all)) {
    mkdirSync(dirname(join(workspace, file)), { recursive: true });
    writeFileSync(join(workspace, file), content);
  }

  return workspace;
}

test('accepts names that exist, and placeholders', () => {
  const text =
    'See rule `areas`, the rules `areas` and `nestjs`, `add-job.skill.mdc`, command `impact`, `package.json`, ' +
    '`libs/domains/<domain>/areas`, `tools/structure/layout.json`, `nx run structure:check`, `@forepath/code:area`';

  assert.deepEqual(findUnknownNames(text, known), []);
});

test('reports files, rules, skills, commands and generators that are missing', () => {
  const text =
    '`tools/gone.mjs`, `gone.json`, rules `areas` and `old`, `old.mdc`, `old.skill.mdc`, command `old`, ' +
    '`nx run structure:old`, `nx run old:check`, `@forepath/code:old`';

  assert.deepEqual(findUnknownNames(text, known).sort(), [
    'command "nx run old:check"',
    'command "nx run structure:old"',
    'command "old"',
    'file "gone.json"',
    'file "tools/gone.mjs"',
    'generator "old"',
    'rule "old"',
    'skill "old"',
  ]);
});

test('writes the folders of the layout into their block and keeps the rest', () => {
  const text =
    'before\n<!-- layout:folders -->\nold\n<!-- /layout -->\nafter\n';
  const result = withGeneratedParts(text);

  assert.match(result, /^before\n/);
  assert.match(result, /\| backend \| `services\/` \|/);
  assert.match(result, /after\n$/);
  assert.doesNotMatch(result, /\nold\n/);
  assert.equal(withGeneratedParts(result), result);
});

test('reports an outdated block until it is written', () => {
  const file = '.agenstra/rules/areas.mdc';
  const workspace = createWorkspace({
    [file]: '<!-- layout:folders -->\n<!-- /layout -->\n',
  });

  try {
    assert.match(checkAgentRules(workspace)[0].message, /--update/);
    checkAgentRules(workspace, { update: true });
    assert.match(readFileSync(join(workspace, file), 'utf8'), /services/);
    // layout.json is named in the table, but is missing in this test folder
    assert.deepEqual(
      checkAgentRules(workspace).map(({ message }) => message),
      [
        'It names the file "tools/structure/layout.json", which does not exist.',
      ],
    );
  } finally {
    rmSync(workspace, { recursive: true });
  }
});

test('limits what is always loaded', () => {
  const workspace = createWorkspace({
    '.agenstra/rules/long.mdc': `alwaysApply: true\n${'text\n'.repeat(300)}`,
  });

  try {
    assert.match(checkAgentRules(workspace)[0].message, /always load/);
  } finally {
    rmSync(workspace, { recursive: true });
  }
});

test('accepts a workspace without rules', () => {
  const workspace = createWorkspace({});

  try {
    assert.deepEqual(checkAgentRules(workspace), []);
  } finally {
    rmSync(workspace, { recursive: true });
  }
});
