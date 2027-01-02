import { TOOL_EMBED_TEXT_LIMIT } from '../constants/tool-embed.constants';

import { asNumber, asRecord, asString, toResultText, truncateText } from './tool-values.utils';

describe('tool values', () => {
  it('only accept the wanted type', () => {
    expect([asRecord({ a: 1 }), asRecord([1]), asRecord(null)]).toEqual([{ a: 1 }, undefined, undefined]);
    expect([asString('a'), asString(1)]).toEqual(['a', undefined]);
    expect([asNumber(1), asNumber(Number.NaN), asNumber('1')]).toEqual([1, undefined, undefined]);
  });

  it('cut long texts and say so', () => {
    expect(truncateText('abc', 3)).toEqual({ text: 'abc', truncated: false });
    expect(truncateText('abcd', 3)).toEqual({ text: 'abc\n...', truncated: true });
    expect(truncateText('x'.repeat(TOOL_EMBED_TEXT_LIMIT + 1)).truncated).toBe(true);
  });

  it('show every answer as text', () => {
    const circular: Record<string, unknown> = {};

    circular['self'] = circular;
    expect([undefined, null, 'a', 1, true].map((value) => toResultText(value))).toEqual(['', '', 'a', '1', 'true']);
    expect(toResultText({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(toResultText(circular)).toBe('[object Object]');
  });
});
