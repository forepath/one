import { normalizeToolName, parseToolCall, parseToolDetailRecord } from './tool-call.utils';

const json = (value: unknown): string => JSON.stringify(value);

describe('normalizeToolName', () => {
  it('uses small letters and underscores', () => {
    expect(normalizeToolName(' Web-Search Now ')).toBe('web_search_now');
  });
});

describe('parseToolDetailRecord', () => {
  it('finds the tool in what surrounds it', () => {
    const tool = { name: 'bash', args: { command: 'ls' } };

    expect(parseToolDetailRecord(json(tool))).toEqual(tool);
    expect(parseToolDetailRecord(json({ eventId: 'e', payload: tool }))).toMatchObject(tool);
    expect(parseToolDetailRecord(json({ success: true, data: { kind: 'toolCall', payload: tool } }))).toMatchObject(
      tool,
    );
    expect(parseToolDetailRecord(json({ payload: { text: 'no tool' } }))).toEqual({ payload: { text: 'no tool' } });
  });

  it('answers nothing without valid details', () => {
    for (const detail of [undefined, ' ', '{', '[1]', '3']) expect(parseToolDetailRecord(detail)).toBeUndefined();
  });
});

describe('parseToolCall', () => {
  it('puts call and answer together, and the call wins', () => {
    expect(
      parseToolCall(
        'Bash',
        json({ args: { command: 'ls' }, title: 'call' }),
        json({ input: { command: 'pwd', workdir: '/app' }, output: 'a', isError: true, title: 'answer' }),
      ),
    ).toEqual({
      name: 'bash',
      args: { command: 'ls', workdir: '/app' },
      result: 'a',
      isError: true,
      title: 'answer',
      message: undefined,
    });
  });

  it('finds the name in the details', () => {
    expect(parseToolCall(undefined, json({ tool: 'Read', filePath: 'a.ts' }))).toMatchObject({
      name: 'read',
      args: { filePath: 'a.ts' },
      isError: false,
    });
    expect(parseToolCall(' ', undefined, json({ name: 'grep', rawOutput: 'x' }))).toMatchObject({ result: 'x' });
    expect(parseToolCall(undefined)).toBeNull();
  });

  it('reads arguments that are a text', () => {
    expect(parseToolCall('bash', json({ args: ' ls -la ' }))?.args).toEqual({ command: 'ls -la' });
    expect(parseToolCall('bash', json({ rawInput: '{"command":"ls"}' }))?.args).toEqual({ command: 'ls' });
    expect(parseToolCall('bash', json({ rawInput: '{broken}' }))?.args).toEqual({ command: '{broken}' });
    expect(parseToolCall('bash', json({ args: ' ' }))?.args).toEqual({});
  });
});
