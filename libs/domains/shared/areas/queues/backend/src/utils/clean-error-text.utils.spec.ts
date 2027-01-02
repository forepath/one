import { cleanErrorText } from './clean-error-text.utils';

describe('cleanErrorText', () => {
  it('keeps what went wrong', () => {
    expect(cleanErrorText('Invoice 7f3b1c9e-1111-4222-8333-444455556666 was not found\n    at Service.run')).toBe(
      'Invoice 7f3b1c9e-1111-4222-8333-444455556666 was not found',
    );
    expect(cleanErrorText('connect ECONNREFUSED 10.0.0.1:5432')).toBe('connect ECONNREFUSED 10.0.0.1:5432');
    expect(cleanErrorText('  ')).toBeNull();
    expect(cleanErrorText(undefined)).toBeNull();
  });

  it('removes addresses, links with secrets, keys and tokens', () => {
    // Put together, so that secret scanners do not take the made-up key for a real one.
    const key = ['sk', 'live', 'made1up2'.repeat(4)].join('_');
    const cleaned = cleanErrorText(
      `To jane.doe@example.com: GET https://user:pw@api.example.com/a?token=abc failed, key ${key}`,
    );

    expect(cleaned).toContain('To [EMAIL_REDACTED]: GET https://');
    expect(cleaned).toContain('api.example.com/a?token=');
    expect(cleaned).not.toMatch(/jane|pw@|abc|made1up2/);
  });

  it('shortens long texts', () => {
    expect(cleanErrorText('word '.repeat(300))).toHaveLength(501);
  });
});
