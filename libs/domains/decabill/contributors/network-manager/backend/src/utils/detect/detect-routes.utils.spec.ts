import { IP_ROUTE4_JSON, IP_ROUTE6_JSON, IP_RULE_JSON } from '../../testing/network-detect.testing';

import { parseIpRouteJson, parseIpRuleJson, resolvePrimaryInterface } from './detect-routes.utils';

describe('detection of routes', () => {
  it('parses unicast routes and policy rules', () => {
    const routes = [...parseIpRouteJson(IP_ROUTE4_JSON, 'ipv4'), ...parseIpRouteJson(IP_ROUTE6_JSON, 'ipv6')];

    expect(routes).toHaveLength(6);
    expect(routes[0]).toMatchObject({ destination: 'default', gateway: '172.31.1.1', device: 'eth0', metric: 100 });
    expect(routes.some((route) => route.destination === '192.0.2.0/24')).toBe(false);
    expect(resolvePrimaryInterface(routes)).toBe('eth0');
    expect(parseIpRuleJson(IP_RULE_JSON, 'ipv4')[1]).toEqual({
      priority: 100,
      selector: 'from 10.0.0.0/16',
      table: '200',
      family: 'ipv4',
    });
  });
});
