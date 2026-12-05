import { CORRELATION_ID_PATTERN, normalizeIncomingCorrelationId } from './correlation-id.validation';

describe('normalizeIncomingCorrelationId', () => {
  it('accepts UUIDs and ids from the allowed character set', () => {
    expect(normalizeIncomingCorrelationId('8a7c1f6e-1b2c-4d3e-9f00-123456789abc')).toBe(
      '8a7c1f6e-1b2c-4d3e-9f00-123456789abc',
    );
    expect(normalizeIncomingCorrelationId('Root=1-abc:span.2_x')).toBeUndefined();
    expect(normalizeIncomingCorrelationId('span:1.2_x-Y')).toBe('span:1.2_x-Y');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeIncomingCorrelationId('  abc  ')).toBe('abc');
  });

  it('rejects empty, too long and non-string values', () => {
    expect(normalizeIncomingCorrelationId('')).toBeUndefined();
    expect(normalizeIncomingCorrelationId('   ')).toBeUndefined();
    expect(normalizeIncomingCorrelationId('a'.repeat(129))).toBeUndefined();
    expect(normalizeIncomingCorrelationId(undefined)).toBeUndefined();
    expect(normalizeIncomingCorrelationId(42)).toBeUndefined();
    expect(normalizeIncomingCorrelationId('a'.repeat(128))).toBe('a'.repeat(128));
  });

  it('rejects control characters, whitespace and markup', () => {
    expect(normalizeIncomingCorrelationId('abc\r\nX-Injected: 1')).toBeUndefined();
    expect(normalizeIncomingCorrelationId('a b')).toBeUndefined();
    expect(normalizeIncomingCorrelationId('<script>')).toBeUndefined();
    expect(normalizeIncomingCorrelationId('a/b')).toBeUndefined();
  });

  it('exposes the pattern', () => {
    expect(CORRELATION_ID_PATTERN.test('abc')).toBe(true);
  });
});
