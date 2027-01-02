import { createHash } from 'crypto';

import { AGENSTRA_OPENCODE_PLATFORM_WIRE_VERSION } from '@forepath/agenstra/shared/util-opencode-config';

import { hashConfigRevision, hashEgressRevision } from './opencode-sync-revision.utils';

describe('hashConfigRevision', () => {
  it('changes when platform wire version is reflected in the payload', () => {
    const config = { model: 'azure/gpt-5.5', agents: {} };
    const secrets = { AZURE_API_KEY: 'x' };
    const hash = hashConfigRevision(config, secrets);

    expect(hash).toHaveLength(64);
    expect(hash).not.toEqual(
      // Overlay-only hash (pre-fix) must differ once platform inject + version are included.
      createHash('sha256')
        .update(JSON.stringify({ config, secrets: { AZURE_API_KEY: 'x' } }))
        .digest('hex'),
    );
    expect(AGENSTRA_OPENCODE_PLATFORM_WIRE_VERSION).toBeGreaterThan(0);
  });

  it('is stable for the same effective config and secrets', () => {
    const config = { model: 'azure/gpt-5.5', agents: { test: { mode: 'primary' } } };
    const a = hashConfigRevision(config, { B: '2', A: '1' });
    const b = hashConfigRevision(config, { A: '1', B: '2' });

    expect(a).toBe(b);
  });

  const policy = (mode: string, deny: string[] = []) =>
    ({
      egress: {
        mode,
        allowHosts: [],
        denyHosts: deny.map((value) => ({ value, source: 'global' })),
        denyUrlPatterns: [],
        networkAllow: [],
        blockPrivateNetworks: true,
        blockIpLiterals: false,
        logAllowed: true,
        scalarSources: { mode: 'global', blockPrivateNetworks: null, blockIpLiterals: null, logAllowed: null },
      },
      messageFilters: [],
    }) as never;

  it('includes the platform policy in the revision hash', () => {
    const config = { model: 'x/y' };

    expect(hashConfigRevision(config, {}, policy('off'))).not.toBe(hashConfigRevision(config, {}, policy('enforce')));
    expect(hashEgressRevision(policy('enforce', ['a.example']))).toBe(
      hashEgressRevision(policy('enforce', ['a.example'])),
    );
    expect(hashEgressRevision(undefined)).toBeNull();
  });
});
