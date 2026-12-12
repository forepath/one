import { spawnSync } from 'child_process';

import {
  bootstrapTokenMatches,
  buildCloudInitPayloadUrl,
  buildRemoteUserDataStub,
  CLOUD_INIT_BOOTSTRAP_TOKEN_HEADER,
  DEFAULT_CLOUD_INIT_PAYLOAD_TTL_MINUTES,
  generateBootstrapToken,
  isRemoteDeliverableScript,
  resolveCloudInitPayloadTtlMinutes,
  resolvePublicApiBaseUrl,
  sha256Hex,
} from './remote-user-data.utils';

describe('remote-user-data.utils', () => {
  describe('bootstrap tokens', () => {
    it('generates distinct 256-bit base64url tokens', () => {
      const first = generateBootstrapToken();
      const second = generateBootstrapToken();

      expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(first, 'base64url')).toHaveLength(32);
      expect(first).not.toBe(second);
    });

    it('matches a token against its stored sha256 hash only', () => {
      const token = generateBootstrapToken();
      const hash = sha256Hex(token);

      expect(bootstrapTokenMatches(token, hash)).toBe(true);
      expect(bootstrapTokenMatches(generateBootstrapToken(), hash)).toBe(false);
      expect(bootstrapTokenMatches(hash, hash)).toBe(false);
    });

    it.each([undefined, null, '', 'short', 'x'.repeat(43) + '!'])('rejects malformed token %p', (token) => {
      const hash = sha256Hex(generateBootstrapToken());

      expect(bootstrapTokenMatches(token as string | undefined, hash)).toBe(false);
    });

    it('rejects a missing or malformed stored hash (wiped payloads)', () => {
      const token = generateBootstrapToken();

      expect(bootstrapTokenMatches(token, null)).toBe(false);
      expect(bootstrapTokenMatches(token, undefined)).toBe(false);
      expect(bootstrapTokenMatches(token, 'not-a-hash')).toBe(false);
    });
  });

  describe('resolvePublicApiBaseUrl', () => {
    it('accepts https URLs and strips trailing slashes', () => {
      expect(resolvePublicApiBaseUrl(' https://billing.example.com/api/ ')).toBe('https://billing.example.com/api');
      expect(resolvePublicApiBaseUrl('https://billing.example.com:8443')).toBe('https://billing.example.com:8443');
    });

    it.each([
      undefined,
      '',
      '   ',
      'http://billing.example.com/api',
      'ftp://billing.example.com',
      'https://user:pass@billing.example.com/api',
      'https://billing.example.com/api?x=1',
      'https://billing.example.com/api#frag',
      'not a url',
    ])('rejects %p', (value) => {
      expect(resolvePublicApiBaseUrl(value)).toBeNull();
    });

    it('keeps a URL with shell-special characters usable in the stub (shell quoting)', () => {
      const baseUrl = resolvePublicApiBaseUrl("https://billing.example.com/a'pi$(id)") as string;
      const stub = buildRemoteUserDataStub({
        payloadUrl: buildCloudInitPayloadUrl(baseUrl, 'id'),
        tenantId: 'default',
        token: generateBootstrapToken(),
        contentSha256: sha256Hex('x'),
      });

      expect(spawnSync('bash', ['-n'], { input: stub }).status).toBe(0);
      expect(stub).toContain("DECABILL_URL='https://billing.example.com/a'\\''pi$(id)/public/cloud-init/payloads/id'");
    });
  });

  describe('resolveCloudInitPayloadTtlMinutes', () => {
    it('defaults to 60 minutes and clamps to 5..1440', () => {
      expect(resolveCloudInitPayloadTtlMinutes(undefined)).toBe(DEFAULT_CLOUD_INIT_PAYLOAD_TTL_MINUTES);
      expect(resolveCloudInitPayloadTtlMinutes('abc')).toBe(DEFAULT_CLOUD_INIT_PAYLOAD_TTL_MINUTES);
      expect(resolveCloudInitPayloadTtlMinutes('1')).toBe(5);
      expect(resolveCloudInitPayloadTtlMinutes('90')).toBe(90);
      expect(resolveCloudInitPayloadTtlMinutes('100000')).toBe(1440);
    });
  });

  it('treats only executable scripts as remote deliverable', () => {
    expect(isRemoteDeliverableScript('#!/bin/bash\necho hi')).toBe(true);
    expect(isRemoteDeliverableScript('#!/bin/sh\necho hi')).toBe(true);
    expect(isRemoteDeliverableScript('#cloud-config\npackages: []')).toBe(false);
    expect(isRemoteDeliverableScript('echo hi')).toBe(false);
  });

  it('builds the payload URL below the public prefix', () => {
    expect(buildCloudInitPayloadUrl('https://b.example.com/api', 'abc')).toBe(
      'https://b.example.com/api/public/cloud-init/payloads/abc',
    );
  });

  describe('buildRemoteUserDataStub', () => {
    const params = {
      payloadUrl: 'https://billing.example.com/api/public/cloud-init/payloads/11111111-2222-3333-4444-555555555555',
      tenantId: 'acme',
      token: generateBootstrapToken(),
      contentSha256: sha256Hex('#!/bin/bash\necho payload'),
    };

    it('is a bash script of predictable size carrying URL, tenant, token header and checksum', () => {
      const stub = buildRemoteUserDataStub(params);

      expect(stub.startsWith('#!/bin/bash\n')).toBe(true);
      expect(Buffer.byteLength(stub, 'utf8')).toBeLessThan(2048);
      expect(stub).toContain(`DECABILL_URL='${params.payloadUrl}'`);
      expect(stub).toContain(`DECABILL_TENANT='acme'`);
      expect(stub).toContain(`DECABILL_SHA256='${params.contentSha256}'`);
      expect(stub).toContain(`${CLOUD_INIT_BOOTSTRAP_TOKEN_HEADER}: $DECABILL_TOKEN`);
      expect(stub).toContain("--proto '=https'");
      expect(stub).toContain('sha256sum -c --status');
      expect(stub).toContain('"$DECABILL_URL/ack"');
      // tmpfs (/run) is mounted noexec on Ubuntu: the payload runs through its shebang interpreter.
      expect(stub).toContain('decabill_interpreter="${decabill_shebang#\\#!}"');
      expect(stub).toContain('$decabill_interpreter "$DECABILL_FILE"');
      expect(stub).not.toMatch(/^"\$DECABILL_FILE"$/m);
    });

    it('is valid bash syntax', () => {
      const result = spawnSync('bash', ['-n'], { input: buildRemoteUserDataStub(params) });

      expect(result.status).toBe(0);
    });

    it('quotes values for the shell', () => {
      const stub = buildRemoteUserDataStub({ ...params, tenantId: "a'b" });

      expect(stub).toContain(`DECABILL_TENANT='a'\\''b'`);
      expect(spawnSync('bash', ['-n'], { input: stub }).status).toBe(0);
    });
  });
});
