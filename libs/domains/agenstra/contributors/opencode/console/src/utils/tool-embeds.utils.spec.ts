import { type ToolCall, parseToolCall } from '@forepath/agenstra/frontend/util-contributor-host';

import { buildToolEmbed } from './tool-embeds.utils';

/** What the chat shows for a tool, as it stores the call and its answer. */
const embed = (name: string, call?: unknown, result?: unknown) =>
  buildToolEmbed(
    parseToolCall(
      name,
      call === undefined ? undefined : JSON.stringify(call),
      result === undefined ? undefined : JSON.stringify(result),
    ) as ToolCall,
  );

describe('buildToolEmbed', () => {
  it('shows nothing for tools of others', () => {
    expect(embed('question', { args: { command: 'x' } })).toBeUndefined();
  });

  it('shows nothing where a call says nothing', () => {
    for (const name of [
      'bash',
      'read',
      'glob',
      'grep',
      'edit',
      'write',
      'patch',
      'webfetch',
      'websearch',
      'task',
      'skill',
    ]) {
      expect(embed(name, { args: {} })).toBeUndefined();
    }
  });

  it('shows a command with its output', () => {
    expect(embed('bash', { args: { command: 'ls', workdir: '/app' } }, { result: 'a\nb', isError: true })).toEqual({
      kind: 'bash',
      command: 'ls',
      workdir: '/app',
      output: 'a\nb',
      truncated: false,
      isError: true,
    });
    expect(embed('shell', { rawInput: 'pwd' })).toMatchObject({ kind: 'bash', command: 'pwd' });
    expect(embed('bash', undefined, { result: 'only output' })).toMatchObject({
      command: 'bash',
      output: 'only output',
    });
    expect(embed('bash', { title: 'npm test', args: {} })).toMatchObject({ command: 'npm test' });
  });

  it('shows what was read', () => {
    expect(embed('read', { args: { filePath: 'a.ts', offset: 2, limit: 9 } }, { output: 'text' })).toEqual({
      kind: 'read',
      filePath: 'a.ts',
      offset: 2,
      limit: 9,
      content: 'text',
      truncated: false,
    });
    expect(embed('read', { title: 'src/a.ts', args: {} })).toMatchObject({ filePath: 'src/a.ts' });
    expect(embed('read', undefined, { result: 'text' })).toMatchObject({ filePath: 'file' });
  });

  it('shows found files and hits', () => {
    const paths = Array.from({ length: 1000 }, (_, index) => `${index}.ts`);

    expect(embed('glob', { args: { pattern: '*.ts', path: 'src' } }, { result: paths.join('\n') })).toMatchObject({
      kind: 'glob',
      pattern: '*.ts',
      path: 'src',
      truncated: true,
      total: 1000,
    });
    expect(embed('grep', { args: { pattern: 'x', include: '*.ts' } }, { result: 'a.ts:1:x' })).toEqual({
      kind: 'grep',
      pattern: 'x',
      path: undefined,
      include: '*.ts',
      hits: [{ path: 'a.ts', line: 1, snippet: 'x' }],
      truncated: false,
      total: 1,
    });
  });

  it('shows changes of files', () => {
    expect(embed('edit', { args: { filePath: 'a', oldString: 'x', newString: 'y' } }, { result: 'ok' })).toEqual({
      kind: 'edit',
      filePath: 'a',
      oldString: 'x',
      newString: 'y',
      content: undefined,
      truncated: false,
    });
    expect(embed('str_replace', { args: { path: 'a' } }, { result: 'done' })).toMatchObject({ content: 'done' });
    expect(embed('write', { args: { file: 'a', contents: 'text' } })).toMatchObject({ kind: 'write', content: 'text' });
    expect(embed('apply_patch', { args: { patchText: '+a\n-b' } })).toEqual({
      kind: 'patch',
      lines: [
        { kind: 'add', text: '+a' },
        { kind: 'remove', text: '-b' },
      ],
      truncated: false,
    });
  });

  it('shows pages and searches in the web', () => {
    expect(embed('webfetch', { args: { url: 'https://a', format: 'text' } }, { result: 'body' })).toMatchObject({
      kind: 'webfetch',
      url: 'https://a',
      format: 'text',
      body: 'body',
    });
    expect(embed('web-search', { args: { q: 'x' } }, { result: [{ title: 'A', url: 'u' }] })).toMatchObject({
      kind: 'websearch',
      query: 'x',
      hits: [{ title: 'A', url: 'u' }],
      total: 1,
    });
  });

  it('shows subagents, skills and failed calls', () => {
    expect(
      embed(
        'task',
        { args: { description: 'Look', prompt: 'Look at it', subagent_type: 'explore' } },
        { result: 'ok' },
      ),
    ).toEqual({
      kind: 'task',
      description: 'Look',
      prompt: 'Look at it',
      subagentType: 'explore',
      resultPreview: 'ok',
      truncated: false,
    });
    expect(embed('skill', { args: { skill: 'pdf' } })).toMatchObject({ kind: 'skill', name: 'pdf' });
    expect(embed('invalid', { args: { tool: 'x', error: 'No' } })).toEqual({ kind: 'invalid', tool: 'x', error: 'No' });
    expect(embed('invalid', { args: {} })).toEqual({ kind: 'invalid', tool: 'unknown', error: 'Invalid tool call' });
  });

  it('cuts long texts', () => {
    const view = embed('write', { args: { path: 'a', content: 'x'.repeat(200_000) } });

    expect(view).toMatchObject({ truncated: true });
    expect((view as { content: string }).content.length).toBeLessThan(200_000);
  });
});
