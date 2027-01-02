import { mergeSlashCommands, slashCommandsOfConfiguration } from './slash-commands.utils';

describe('mergeSlashCommands', () => {
  it('keeps each command once and completes it', () => {
    expect(
      mergeSlashCommands([
        { name: 'ship', description: 'Ships', source: 'command' },
        { name: '/ship', description: ' ' },
        { name: ' ' },
        { name: '/' },
        { name: '/audit' },
      ]),
    ).toEqual([
      { name: '/audit', description: undefined, source: undefined },
      { name: '/ship', description: 'Ships', source: 'command' },
    ]);
  });
});

describe('slashCommandsOfConfiguration', () => {
  it('puts built-in, inherited and own commands together', () => {
    const commands = slashCommandsOfConfiguration({
      secretKeys: [],
      inheritedAdditive: [{ path: '/commands', keys: ['above'] }],
      effective: { commands: { above: { description: 'From above' }, broken: null } },
      config: { commands: { review: { description: 'My review' }, plain: { description: 3 } } },
    });

    expect(commands.map(({ name, description }) => [name, description])).toEqual([
      ['/above', 'From above'],
      ['/broken', undefined],
      ['/init', 'guided AGENTS.md setup'],
      ['/plain', undefined],
      ['/review', 'My review'],
    ]);
  });

  it('knows the built-in commands without a configuration', () => {
    expect(slashCommandsOfConfiguration({ config: { commands: [] as never }, secretKeys: [] })).toHaveLength(2);
  });
});
