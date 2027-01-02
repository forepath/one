import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { ListsStore } from './lists.store';

const RULES = [
  { action: 'bash', effect: 'ask' },
  { action: 'edit', effect: 'allow' },
];
const open = (options: Parameters<typeof createEditor>[0]) => ({
  ...createEditor(options),
  lists: TestBed.inject(ListsStore),
});

describe('ListsStore', () => {
  it('adds, changes, moves and removes rules', () => {
    const { lists, config } = open({ config: { permissions: RULES } });

    lists.addRule('permissions', { action: 'read', effect: 'deny' });
    lists.moveRule('permissions', 2, -2);
    lists.moveRule('permissions', 0, -1);
    lists.updateRuleField('permissions', 1, 'effect', 'deny');
    lists.updateRuleField('permissions', 9, 'effect', 'deny');
    lists.removeRule('permissions', 2);

    expect(config()).toEqual({
      permissions: [
        { action: 'read', effect: 'deny' },
        { action: 'bash', effect: 'deny' },
      ],
    });
    expect(lists.isRuleFieldDirty('permissions', 0, 'action')).toBe(true);
    lists.removeRule('permissions', 0);
    lists.removeRule('permissions', 0);
    expect(config()).toEqual({});
  });

  it('shows removed rules until they are saved', () => {
    const { lists } = open({ config: { permissions: RULES } });

    lists.removeRule('permissions', 1);

    expect(lists.ruleEntries('permissions')).toEqual([
      { ...RULES[0], __index: 0, __dirty: false, __deleted: false },
      { ...RULES[1], __index: 1, __dirty: true, __deleted: true },
    ]);
  });

  it('shows the rules of the level above where that locks them', () => {
    const { lists, config } = open({
      layer: 'workspace',
      effective: { permissions: RULES },
      lockedPaths: ['/permissions'],
    });

    lists.addRule('permissions', { action: 'x' });
    lists.updateRuleField('permissions', 0, 'effect', 'deny');
    lists.moveRule('permissions', 0, 1);
    lists.removeRule('permissions', 0);

    expect(lists.ruleEntries('permissions').map(({ __dirty }) => __dirty)).toEqual([false, false]);
    expect(config()).toEqual({});
  });

  it('changes paths and keeps inherited ones', () => {
    const { lists, config } = open({
      layer: 'workspace',
      config: { skills: ['./a', './b'] },
      inheritedAdditive: [{ path: '/skills', items: ['./above', 3] }],
    });

    lists.addPathListEntry('skills', ' ./c ');
    lists.addPathListEntry('skills', ' ');
    lists.updatePathListEntry('skills', 0, './z');
    lists.updatePathListEntry('skills', -1, './no');
    lists.removePathListEntry('skills', 2);
    lists.removePathListEntry('skills', 1);
    lists.removePathListEntry('skills', 7);

    expect(config()).toEqual({ skills: ['./z'] });
    expect(lists.pathListEntries('skills', '/skills')).toEqual([
      { value: './above', inherited: true, index: -1, dirty: false, deleted: false },
      { value: './z', inherited: false, index: 0, dirty: true, deleted: false },
      { value: './b', inherited: false, index: 1, dirty: true, deleted: true },
    ]);
  });

  it('changes no locked paths', () => {
    const { lists, config } = open({ config: { skills: ['./a'] }, lockedPaths: ['/skills'] });

    lists.addPathListEntry('skills', './b');
    lists.updatePathListEntry('skills', 0, './b');
    lists.removePathListEntry('skills', 0);

    expect(config()).toEqual({ skills: ['./a'] });
  });
});
