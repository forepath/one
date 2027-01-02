import {
  describeLookup,
  describeSignatureKind,
  describeVerificationVerdict,
  VERIFICATION_VERDICT_VARIANTS,
} from './document-verification.labels';

describe('labels of a checked document', () => {
  it('has a color and a text for every verdict', () => {
    const verdicts = ['authentic', 'unknown', 'modified', 'invalid'] as const;

    expect(verdicts.map((verdict) => VERIFICATION_VERDICT_VARIANTS[verdict])).toEqual([
      'success',
      'warning',
      'danger',
      'danger',
    ]);
    expect(new Set(verdicts.map(describeVerificationVerdict)).size).toBe(4);
  });

  it('names who has signed', () => {
    expect(describeSignatureKind({ valid: true, kind: 'platform_seal' })).toBe('Seal');
    expect(describeSignatureKind({ valid: true, kind: 'signer' })).toBe('Signer');
    expect(describeSignatureKind({ valid: false })).toBe('Other signature');
  });

  it('describes a known document id', () => {
    const lookup = { found: true, documentId: 'ABC1234', registeredAt: '2026-12-01T10:00:00Z' };

    expect(describeLookup(lookup)).toContain('Document ID ABC1234 is registered here');
    expect(describeLookup(lookup)).not.toContain('sealed');
    expect(describeLookup({ ...lookup, signed: true })).toContain('The registry entry is sealed.');
  });
});
