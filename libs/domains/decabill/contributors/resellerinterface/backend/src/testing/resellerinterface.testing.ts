import axios from 'axios';

export const RESELLERINTERFACE_TEST_VALUES = {
  RESELLERINTERFACE_USERNAME: 'api',
  RESELLERINTERFACE_PASSWORD: 'pass',
};
export const RESELLERINTERFACE_TEST_CREDENTIALS = { strict: true, values: RESELLERINTERFACE_TEST_VALUES };
export const RESELLERINTERFACE_TEST_OWNER = {
  type: 'person' as const,
  firstName: 'Ada',
  lastName: 'Lovelace',
  street: 'Street 1',
  postalCode: '10115',
  city: 'Berlin',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'ada@example.com',
};

export interface ResellerInterfaceTestRequest {
  path: string;
  form: Record<string, string>;
  cookie?: string;
}

/** An account with the domain `example.de`. */
export function resellerInterfaceTestAnswers(): Record<string, unknown> {
  return {
    'reseller/login': { coreSID: 'session-1234' },
    'domain/list': { list: [{ domainID: 7, domain: 'example.de', domainAce: 'example.de', state: 'ACTIVE' }] },
    'domain/details': { domain: { state: 'ACTIVE', nameserver: { LIVE: [{ nameserver: 'NS1.example.net' }] } } },
    'domain/getDnssec': { dnssec: {} },
    'billing/listForRenewal': {
      list: [{ productGroup: 'domain', name: 'example.de', renew: true, expireDate: '02.09.2099' }],
    },
    'tld/details': { tldInfo: { settings: { feature: { dnssecMode: 'DNSKEY' } } } },
    'handle/create': { handleName: 'ADA1' },
  };
}

/** Answers by path; of a list each request gets the next one. */
export function fakeResellerInterface(answers: Record<string, unknown>): ResellerInterfaceTestRequest[] {
  const requests: ResellerInterfaceTestRequest[] = [];

  jest.spyOn(axios, 'request').mockImplementation(async ({ url, data, headers }) => {
    const path = String(url).replace('https://core.resellerinterface.de/', '');

    requests.push({
      path,
      form: Object.fromEntries(new URLSearchParams(data as string)),
      cookie: (headers as Record<string, string>)['Cookie'],
    });
    const answer = answers[path];
    const next = Array.isArray(answer) ? answer.shift() : answer;

    return { status: 200, headers: {}, data: { state: 1000, ...(next as object) } } as never;
  });

  return requests;
}
