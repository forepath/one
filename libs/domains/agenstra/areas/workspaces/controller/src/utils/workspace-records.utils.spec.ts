import { toWorkspaceRecord } from './workspace-records.utils';

describe('toWorkspaceRecord', () => {
  it('leaves out everything that signs in to the agent manager', () => {
    const at = new Date('2026-01-01');
    const open = {
      id: 'w1',
      name: 'Main',
      description: 'First',
      endpoint: 'https://manager.test',
      authenticationType: 'oidc',
      userId: 'u1',
      createdAt: at,
      updatedAt: at,
    };
    const secret = {
      apiKey: 'a',
      oidcClientId: 'b',
      oidcClientSecret: 'c',
      oidcIssuer: 'd',
      oidcScope: 'e',
      mtlsCertificate: 'f',
      mtlsPrivateKey: 'g',
    };

    expect(toWorkspaceRecord({ ...open, ...secret } as never)).toEqual(open);
  });
});
