import { IntegrationUrlRejectedError } from './integration-url-rejected.error';
import {
  assertOutboundIntegrationUrl,
  isInternalIntegrationHostAllowed,
  stripCredentialHeaders,
} from './outbound-integration-url.utils';

jest.mock('node:dns', () => ({
  promises: {
    lookup: jest.fn(),
  },
}));

const dns = require('node:dns') as { promises: { lookup: jest.Mock } };

describe('outbound-integration-url.utils', () => {
  const { NODE_ENV: nodeEnvironment, INTEGRATION_ALLOWED_INTERNAL_HOSTS: allowedHosts } = process.env;

  beforeEach(() => {
    delete process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS;
    dns.promises.lookup.mockReset();
  });

  afterEach(() => {
    process.env.NODE_ENV = nodeEnvironment;

    if (allowedHosts === undefined) delete process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS;
    else process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS = allowedHosts;
  });

  it('rejects non-http(s) URLs and embedded credentials', async () => {
    await expect(assertOutboundIntegrationUrl('ftp://ci.example.com')).rejects.toBeInstanceOf(
      IntegrationUrlRejectedError,
    );
    await expect(assertOutboundIntegrationUrl('https://u:p@ci.example.com')).rejects.toBeInstanceOf(
      IntegrationUrlRejectedError,
    );
  });

  it('rejects private literals and local hostnames unless allowlisted', async () => {
    await expect(assertOutboundIntegrationUrl('http://192.168.1.10')).rejects.toThrow(/private or loopback/);
    await expect(assertOutboundIntegrationUrl('http://[::1]:8080')).rejects.toThrow(/private or loopback/);
    await expect(assertOutboundIntegrationUrl('http://localhost:8080')).rejects.toThrow(/private or loopback/);

    process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS = '192.168.1.10, localhost';

    await expect(assertOutboundIntegrationUrl('http://192.168.1.10')).resolves.toBeInstanceOf(URL);
    await expect(assertOutboundIntegrationUrl('http://localhost:8080')).resolves.toBeInstanceOf(URL);
  });

  it('rejects hostnames resolving to private addresses outside the test environment', async () => {
    process.env.NODE_ENV = 'production';
    dns.promises.lookup.mockResolvedValueOnce([{ address: '10.0.0.4', family: 4 }]);

    await expect(assertOutboundIntegrationUrl('https://ci.example.com')).rejects.toThrow(/resolves to a private/);

    dns.promises.lookup.mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }]);

    await expect(assertOutboundIntegrationUrl('https://ci.example.com')).resolves.toBeInstanceOf(URL);
  });

  it('supports the allow-all wildcard', () => {
    process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS = '*';

    expect(isInternalIntegrationHostAllowed('anything.internal')).toBe(true);
  });

  it('strips credential headers', () => {
    const headers = stripCredentialHeaders({ Authorization: 'Bearer x', 'PRIVATE-TOKEN': 'y', Accept: 'text/plain' });

    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('private-token')).toBeNull();
    expect(headers.get('accept')).toBe('text/plain');
  });
});
