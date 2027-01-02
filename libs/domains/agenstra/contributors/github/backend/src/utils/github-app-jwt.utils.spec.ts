import { createPublicKey, createVerify } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

import { GITHUB_TEST_PRIVATE_KEY, GITHUB_TEST_PUBLIC_KEY } from '../testing/github.testing';

import { createGitHubAppJwt } from './github-app-jwt.utils';

describe('createGitHubAppJwt', () => {
  it('signs a verifiable RS256 app JWT', () => {
    const jwt = createGitHubAppJwt('123', GITHUB_TEST_PRIVATE_KEY, 1_700_000_000_000);
    const [h, p, s] = jwt.split('.');
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString()) as { iss: string; exp: number; iat: number };
    const verifier = createVerify('RSA-SHA256');

    verifier.update(`${h}.${p}`);
    expect(verifier.verify(createPublicKey(GITHUB_TEST_PUBLIC_KEY), Buffer.from(s, 'base64url'))).toBe(true);
    expect(payload.iss).toBe('123');
    expect(payload.exp - payload.iat).toBe(600);
    expect(() => createGitHubAppJwt('1', 'not a key')).toThrow(BadRequestException);
  });
});
