import { registerProviderEnvDefaultFields } from '@forepath/decabill/backend/util-contributor-host';

import { OpenSrsClient } from '../clients/opensrs.client';
import { OPENSRS_CREDENTIALS, OPENSRS_PROVIDER_ID } from '../constants/opensrs.constants';
import {
  fakeOpenSrs,
  OPENSRS_TEST_CREDENTIALS as credentials,
  type OpenSrsTestHandlers,
  type OpenSrsTestRequest,
  opsAnswer as answer,
} from '../testing/opensrs.testing';
import type { OpsValue } from '../types/opensrs-xml.types';

import { OpenSrsDns } from './opensrs.dns';

describe('OpenSrsDns', () => {
  let requests: OpenSrsTestRequest[];
  let handlers: OpenSrsTestHandlers;
  const client = new OpenSrsClient();

  beforeAll(() => registerProviderEnvDefaultFields(OPENSRS_PROVIDER_ID, OPENSRS_CREDENTIALS));

  beforeEach(() => {
    handlers = {};
    requests = fakeOpenSrs(handlers);
  });

  afterEach(() => jest.restoreAllMocks());

  it('is known under the name of the registrar', () => {
    const provider = new OpenSrsDns(client);

    expect([provider.getType(), provider.getDisplayName()]).toEqual(['opensrs', 'OpenSRS']);
    expect(provider.getCapabilities()).toEqual({
      recordTypes: ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'],
      zoneCreation: true,
      proxied: false,
    });
    expect(provider.accounts.fields).toEqual(OPENSRS_CREDENTIALS);
  });

  it('writes a zone back with all other records', async () => {
    const zone: Record<string, OpsValue> = {
      A: [{ subdomain: '', ip_address: '192.0.2.1' }],
      TXT: [{ subdomain: 'x', text: 'a "b"' }],
    };

    handlers['get_dns_zone'] = () => answer({ nameservers_ok: '1', records: zone });
    handlers['set_dns_zone'] = () => answer({});

    const provider = new OpenSrsDns(client).accounts.bind(credentials.values);
    const [first] = await provider.listRecords('example.com');

    expect(first).toMatchObject({ type: 'A', name: 'example.com', content: '192.0.2.1' });
    await provider.createRecord('example.com', {
      type: 'MX',
      name: 'example.com',
      content: 'mail.example.com',
      ttl: 1,
      priority: 5,
    });
    expect(requests[requests.length - 1].attributes['records']).toEqual({
      ...zone,
      MX: [{ subdomain: '', hostname: 'mail.example.com', priority: '5' }],
    });

    await provider.deleteRecord('example.com', first.id);
    expect(requests[requests.length - 1].attributes['records']).toEqual({ TXT: zone['TXT'] });
    await expect(provider.deleteRecord('example.com', 'missing')).rejects.toMatchObject({ status: 404 });
    await expect(provider.listRecords('../x')).rejects.toMatchObject({ status: 400 });
  });
});
