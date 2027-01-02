import { joinedAnswers, movedEndpoint, namesAt, previewWarnings, valuesWith } from './app-store-swarm-requests.utils';

const endpoint = (kind: string, fqdn: string) => ({ enabled: true, kind, fqdn }) as never;
const place = {
  serviceFqdn: 'server.example.net',
  address: true,
  domains: [
    { id: 'short', root: 'example.com' },
    { id: 'long', root: 'shop.example.com' },
  ],
};

describe('movedEndpoint', () => {
  it('takes the name of the new server', () => {
    expect(movedEndpoint(endpoint('service', 'old.example.net'), place)).toMatchObject({ fqdn: 'server.example.net' });
    expect(movedEndpoint(endpoint('service', 'old'), { ...place, serviceFqdn: null })).toBe('no_hostname');
  });

  it('keeps names of the customer in the domain that fits best', () => {
    expect(movedEndpoint(endpoint('dns', 'www.shop.example.com'), place)).toMatchObject({
      grantId: 'long',
      recordName: 'www',
    });
    expect(movedEndpoint(endpoint('dns', 'example.com'), place)).toMatchObject({ grantId: 'short', recordName: '@' });
    expect(movedEndpoint(endpoint('dns', 'a.example.org'), place)).toBe('domain_missing');
    expect(movedEndpoint(endpoint('random', 'a.example.net'), { ...place, address: false })).toBe('no_address');
    expect(movedEndpoint(endpoint('custom', 'a.de'), { ...place, address: false })).toMatchObject({ fqdn: 'a.de' });
  });
});

describe('what a change keeps', () => {
  it('has the secrets of an update that is not finished', () => {
    const app = { values: { A: '1', B: '1' } } as never;

    expect(valuesWith(app, { planned: { values: { B: '2' } } } as never)).toEqual({ A: '1', B: '2' });
    expect(valuesWith(app, null)).toEqual({ A: '1', B: '1' });
  });

  it('has former answers unless there is a newer one', () => {
    const answer = (key: string, choice: string) => ({ key, choice }) as never;

    expect(joinedAnswers([answer('a', 'old'), answer('b', 'old')], [answer('b', 'new')])).toEqual([
      { key: 'a', choice: 'old' },
      { key: 'b', choice: 'new' },
    ]);
    expect(joinedAnswers(undefined, undefined)).toEqual([]);
  });

  it('claims every name once, and none without an entry server', () => {
    const bindings = { http: { a: endpoint('custom', 'a.de'), b: endpoint('custom', 'b.de') } } as never;

    expect(namesAt({ item: { id: 'item' } } as never, bindings, bindings)).toEqual({
      itemId: 'item',
      fqdns: ['a.de', 'b.de'],
    });
    expect(namesAt(null, bindings)).toBeNull();
  });
});

describe('previewWarnings', () => {
  it('names what the own stack of a customer does not get', () => {
    const compose = 'configs:\n  a:\n    content: x\nservices:\n  web:\n    security_opt: [no-new-privileges:true]\n';

    expect(previewWarnings(compose, { http: { a: endpoint('custom', 'a.de') } } as never)).toHaveLength(3);
    expect(previewWarnings('services: {}\n', { http: {} } as never)).toEqual([]);
  });
});
