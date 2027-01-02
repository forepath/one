import { isInUse, toRecord, toRow, zoneOf } from './dynadot-dns.utils';

describe('isInUse', () => {
  it.each([
    [{ glue_type: 'DNS' }, true],
    [{ glue_type: 'dns' }, true],
    [{ glue_type: 'NAME_SERVERS' }, false],
    [{}, false],
  ])('reads %j', (glue, expected) => {
    expect(isInUse(glue)).toBe(expected);
  });
});

describe('zoneOf', () => {
  it('names the nameservers in every state', () => {
    const nameservers = ['ns1.dyna-ns.net', 'ns2.dyna-ns.net'];

    expect(zoneOf('example.com', true)).toEqual({
      ref: 'example.com',
      name: 'example.com',
      status: 'active',
      nameservers,
    });
    expect(zoneOf('example.com', false)).toMatchObject({ status: 'pending', nameservers });
  });
});

describe('records', () => {
  const base = { ttl: 1, priority: null, proxied: null };

  it.each([
    [
      { record_type: 'a', record_value1: '192.0.2.1' },
      { ...base, type: 'A', name: 'example.com', content: '192.0.2.1' },
    ],
    [
      { record_type: 'cname', record_value1: 'Host.Example.NET.', sub_host: 'www' },
      { ...base, type: 'CNAME', name: 'www.example.com', content: 'host.example.net' },
    ],
    [
      { record_type: 'mx', record_value1: 'mail.example.com', record_value2: '5' },
      { ...base, type: 'MX', name: 'example.com', content: 'mail.example.com', priority: 5 },
    ],
    [
      { record_type: 'forward', record_value1: 'https://x.example', record_value2: '301' },
      { ...base, type: 'FORWARD', name: 'example.com', content: 'https://x.example', extra: '301' },
    ],
  ])('reads %j', (row, expected) => {
    expect(toRecord(row, 'example.com')).toEqual(expected);
  });

  it.each([
    { record_type: 'a', record_value1: '192.0.2.1' },
    { record_type: 'mx', record_value1: 'mail.example.com', record_value2: '5' },
    { record_type: 'forward', record_value1: 'https://x.example', record_value2: '301', sub_host: 'go' },
  ])('writes %j back unchanged', (row) => {
    expect(toRow(toRecord(row, 'example.com'), 'example.com')).toEqual(row);
  });

  it('stores texts without quotes and mail servers with a priority', () => {
    expect(toRow({ ...base, type: 'TXT', name: 'example.com', content: '"v=spf1 -all"' }, 'example.com')).toEqual({
      record_type: 'txt',
      record_value1: 'v=spf1 -all',
    });
    expect(toRow({ ...base, type: 'MX', name: 'example.com', content: 'mail.example.com' }, 'example.com')).toEqual({
      record_type: 'mx',
      record_value1: 'mail.example.com',
      record_value2: '10',
    });
  });
});
