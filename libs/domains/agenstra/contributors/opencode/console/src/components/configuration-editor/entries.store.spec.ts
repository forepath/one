import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { EntriesStore } from './entries.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  entries: TestBed.inject(EntriesStore),
});
const inherited = {
  layer: 'workspace' as const,
  config: { commands: { own: { template: 'x' } } },
  effective: { commands: { own: { template: 'x' }, review: { template: 'R', description: 'Reviews' } } },
  inheritedAdditive: [{ path: '/commands', keys: ['review'] }],
};

describe('EntriesStore', () => {
  it('lists own, inherited and removed entries', () => {
    const { entries } = open(inherited);

    entries.removeMapEntry('commands', 'own');
    entries.addMapEntry('commands', ' new ', { description: 'New' });

    expect(entries.mapEntries('commands', '/commands')).toEqual([
      { key: 'new', inherited: false, dirty: true, deleted: false, summary: 'New' },
      { key: 'review', inherited: true, dirty: false, deleted: false, summary: 'Reviews' },
      { key: 'own', inherited: false, dirty: true, deleted: true, summary: 'Removed (unsaved)' },
    ]);
  });

  it('shows the entries of the level above where that locks the list', () => {
    const { entries } = open({ layer: 'workspace', effective: { agents: { a: {} } }, lockedPaths: ['/agents'] });

    expect(entries.mapEntries('agents', '/agents')).toMatchObject([{ key: 'a', inherited: true }]);
    entries.addMapEntry('agents', 'b');
    entries.patchMapEntryField('agents', 'a', 'hidden', true);
    expect(entries.mapEntries('agents', '/agents')).toHaveLength(1);
  });

  it('adds no entry twice and none without a name', () => {
    const { entries, config } = open(inherited);

    for (const name of ['own', 'review', ' ']) entries.addMapEntry('commands', name, { template: 'other' });

    expect(config()).toEqual(inherited.config);
  });

  it('only hides or disables inherited entries', () => {
    const { entries, config } = open(inherited);

    entries.setMapEntryString('commands', 'review', 'template', 'changed');
    entries.removeMapEntry('commands', 'review');
    entries.setMapEntryBoolean('commands', 'review', 'hidden', true);

    expect(config()).toEqual({ commands: { own: { template: 'x' }, review: { hidden: true } } });

    entries.setMapEntryBoolean('commands', 'review', 'hidden', false);
    expect(config()).toEqual(inherited.config);
  });

  it('changes fields by their type and knows which changed', () => {
    const { entries, config } = open({ config: { formatter: { x: { command: ['a'] } } } });

    entries.setMapEntryStringList('formatter', 'x', 'command', ' npx \n\n prettier');
    entries.setMapEntryStringList('formatter', 'x', 'environment', 'A=1=2\nB', true);
    entries.setMapEntryNumber('formatter', 'x', 'steps', ' 4 ');
    entries.setMapEntryString('formatter', 'x', 'name', '  ');

    expect(config()).toEqual({
      formatter: { x: { command: ['npx', 'prettier'], environment: { A: '1=2', B: '' }, steps: 4 } },
    });
    expect(entries.mapEntryStringList('formatter', 'x', 'command')).toBe('npx\nprettier');
    expect(entries.mapEntryStringList('formatter', 'x', 'environment')).toBe('A=1=2\nB=');
    expect(entries.mapEntryNumber('formatter', 'x', 'steps')).toBe(4);
    expect(entries.mapEntryString('formatter', 'x', 'steps')).toBe('4');
    expect(entries.mapEntryBoolean('formatter', 'x', 'disabled')).toBe(false);
    expect(entries.mapEntryStringListItems('formatter', 'x', 'command')).toEqual(['npx', 'prettier']);
    expect(entries.mapEntryStringListItems('formatter', 'x', 'steps')).toEqual([]);
    expect(entries.isMapEntryFieldDirty('formatter', 'x', 'command')).toBe(true);
    expect(entries.isMapEntryFieldDirty('formatter', 'x', 'name')).toBe(false);

    entries.setMapEntryStringList('formatter', 'x', 'command', '');
    entries.setMapEntryNumber('formatter', 'x', 'steps', '');
    expect(config()).toEqual({ formatter: { x: { environment: { A: '1=2', B: '' } } } });
  });

  it('describes entries by what they are', () => {
    const { entries } = open({
      config: {
        mcp: {
          servers: {
            far: { type: 'remote', url: 'https://far.example' },
            near: { type: 'local', command: ['npx', 'near'] },
          },
        },
        agents: { a: { mode: 'subagent', model: 'openai/gpt' }, b: {} },
        references: { docs: { path: './docs' }, repo: { repository: 'git@x' } },
        providers: { openai: { models: { gpt: {} } }, mine: {} },
        formatter: { f: { disabled: true }, g: {} },
        commands: { c: {} },
      },
    });
    const summaries = (path: string) =>
      entries.mapEntries(path, `/${path.replace('.', '/')}`).map(({ key, summary }) => `${key}: ${summary}`);

    expect(summaries('mcp.servers')).toEqual(['far: remote: https://far.example', 'near: local: npx near']);
    expect(summaries('agents')).toEqual(['a: subagent (openai/gpt)', 'b: agent']);
    expect(summaries('references')).toEqual(['docs: path: ./docs', 'repo: git: git@x']);
    expect(summaries('providers')).toEqual(['mine: provider', 'openai: OpenAI (1 model(s))']);
    expect(summaries('formatter')).toEqual(['f: disabled', 'g: enabled']);
    expect(summaries('commands')).toEqual(['c: command']);
    expect(entries.mapEntryStringList('providers', 'openai', 'models')).toBe('gpt');
  });
});
