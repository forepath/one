import { registerProviderEnvDefaultFields } from '@forepath/decabill/backend/util-contributor-host';

import { ResellerInterfaceClient } from '../clients/resellerinterface.client';
import { RESELLERINTERFACE_CREDENTIALS, RESELLERINTERFACE_PROVIDER_ID } from '../constants/resellerinterface.constants';
import {
  fakeResellerInterface,
  RESELLERINTERFACE_TEST_VALUES,
  resellerInterfaceTestAnswers,
  type ResellerInterfaceTestRequest,
} from '../testing/resellerinterface.testing';

import { ResellerInterfaceDns } from './resellerinterface.dns';

describe('ResellerInterfaceDns', () => {
  beforeAll(() => registerProviderEnvDefaultFields(RESELLERINTERFACE_PROVIDER_ID, RESELLERINTERFACE_CREDENTIALS));

  let answers: Record<string, unknown>;
  let requests: ResellerInterfaceTestRequest[];
  const sent = (path: string): Record<string, string>[] =>
    requests.filter((request) => request.path === path).map(({ form }) => form);

  beforeEach(() => {
    answers = resellerInterfaceTestAnswers();
    requests = fakeResellerInterface(answers);
  });

  afterEach(() => jest.restoreAllMocks());

  it('is known under the name of the registrar', () => {
    const provider = new ResellerInterfaceDns(new ResellerInterfaceClient());

    expect([provider.getType(), provider.getDisplayName()]).toEqual(['resellerinterface', 'ResellerInterface']);
    expect(provider.getCapabilities()).toEqual({
      recordTypes: ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'],
      zoneCreation: true,
      proxied: false,
    });
    expect(provider.accounts.fields).toEqual(RESELLERINTERFACE_CREDENTIALS);
  });

  it('manages records and the signing of zones', async () => {
    const provider = new ResellerInterfaceDns(new ResellerInterfaceClient()).accounts.bind(
      RESELLERINTERFACE_TEST_VALUES,
    );
    const ns = { id: 1, name: 'example.de', type: 'NS', content: 'ns.ri.example.' };
    const a = { id: 2, name: 'www.example.de', type: 'A', content: '192.0.2.1', ttl: 300 };

    answers['dns/getZoneDetails'] = [{ records: [ns] }, { records: [ns] }, { records: [ns, a] }];
    await expect(provider.getZone('example.de')).resolves.toMatchObject({ nameservers: ['ns.ri.example'] });
    await expect(
      provider.createRecord('example.de', { type: 'A', name: 'www.example.de', content: '192.0.2.1', ttl: 300 }),
    ).resolves.toMatchObject({ id: '2', ttl: 300 });

    answers['domain/getDnssec'] = {
      dnssec: { PENDING: { 0: { type: 'DNSKEY', dnskeyFlag: 257, dnskeyAlgorithm: 8, key: 'a2V5' } } },
    };
    await expect(provider.setDnssec?.('example.de', true)).resolves.toMatchObject({
      enabled: true,
      ds: { algorithm: 8, digestType: 2, publicKey: 'a2V5' },
    });
    expect(sent('dns/enableDnssec')).toHaveLength(1);
  });

  it('refuses records that cannot exist and turns the signing off', async () => {
    const provider = new ResellerInterfaceDns(new ResellerInterfaceClient()).accounts.bind(
      RESELLERINTERFACE_TEST_VALUES,
    );

    answers['dns/getZoneDetails'] = { records: [] };
    await expect(provider.deleteRecord('example.de', 'x')).rejects.toMatchObject({ status: 404 });
    await provider.deleteRecord('example.de', '2');
    expect(sent('dns/deleteRecord')).toEqual([{ domain: 'example.de', id: '2' }]);
    await expect(
      provider.updateRecord('example.de', '2', { type: 'A', name: 'example.de', content: '192.0.2.1', ttl: 1 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(provider.setDnssec?.('example.de', false)).resolves.toEqual({ enabled: false, ds: null });
    expect(sent('dns/disableDnssec')).toHaveLength(1);
  });
});
