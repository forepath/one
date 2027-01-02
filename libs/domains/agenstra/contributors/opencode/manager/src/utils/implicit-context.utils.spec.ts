import { implicitContextNamesOf } from './implicit-context.utils';

describe('implicitContextNamesOf', () => {
  it('only keeps names, never values', () => {
    const names = implicitContextNamesOf({
      instructions: ['AGENTS.md', { path: 'docs.md' }],
      skills: [{ name: 'review' }, 5, 'x'.repeat(301)],
      mcp: { github: { environment: { TOKEN: 'secret' } }, off: { disabled: true } },
      command: { ship: { template: 'secret' } },
      agents: { plan: {} },
    });

    expect(names).toEqual({
      instructions: ['AGENTS.md', 'docs.md'],
      skills: ['review'],
      mcpServers: ['github'],
      commands: ['ship'],
      agents: ['plan'],
      plugins: [],
    });
    expect(JSON.stringify(names)).not.toContain('secret');
  });

  it('keeps at most 100 names of each kind', () => {
    expect(implicitContextNamesOf({ plugins: Array.from({ length: 150 }, (_, i) => `p${i}`) }).plugins).toHaveLength(
      100,
    );
  });
});
