import { createPrivateKey, createSign } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** GitHub App JWT (RS256, `iss` = app id, valid 9 minutes, backdated 60s for clock drift). */
export function createGitHubAppJwt(appId: string, privateKeyPem: string, now = Date.now()): string {
  let key: ReturnType<typeof createPrivateKey>;

  try {
    key = createPrivateKey(privateKeyPem.replace(/\\n/g, '\n'));
  } catch {
    throw new BadRequestException('GitHub App private key is not a valid PEM key');
  }

  const iat = Math.floor(now / 1000) - 60;
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({ iat, exp: iat + 600, iss: appId }));
  const signer = createSign('RSA-SHA256');

  signer.update(`${header}.${payload}`);

  return `${header}.${payload}.${base64Url(signer.sign(key))}`;
}
