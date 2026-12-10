import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { LoginDto } from './login.dto';

const assertion = (overrides: Record<string, unknown> = {}) => ({
  id: 'cred',
  rawId: 'cred',
  type: 'public-key',
  authenticatorAttachment: 'platform',
  clientExtensionResults: {},
  response: { clientDataJSON: 'e30', authenticatorData: 'AA', signature: 'AA', userHandle: 'aGFuZGxl', ...overrides },
});

async function errorsOf(body: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(LoginDto, body), { whitelist: true, forbidNonWhitelisted: true });
  const flatten = (list: typeof errors): string[] =>
    list.flatMap((e) => [...Object.values(e.constraints ?? {}), ...flatten(e.children ?? [])]);

  return flatten(errors);
}

describe('WebAuthn assertion DTO', () => {
  const base = { email: 'key@example.com', password: 'secret', method: 'webauthn' };

  it('accepts browser assertions, incl. post-quantum (ML-DSA-87) signature sizes', async () => {
    expect(await errorsOf({ ...base, webauthn: assertion() })).toEqual([]);
    expect(await errorsOf({ ...base, webauthn: assertion({ signature: 'A'.repeat(6170) }) })).toEqual([]);
  });

  it('rejects unknown fields, non-base64url values and oversized input', async () => {
    expect(await errorsOf({ ...base, webauthn: { ...assertion(), extra: 1 } })).not.toEqual([]);
    expect(await errorsOf({ ...base, webauthn: assertion({ signature: 'a+b/c=' }) })).not.toEqual([]);
    expect(await errorsOf({ ...base, webauthn: assertion({ signature: 'A'.repeat(8193) }) })).not.toEqual([]);
    expect(await errorsOf({ ...base, method: 'sms', webauthn: assertion() })).not.toEqual([]);
  });
});
