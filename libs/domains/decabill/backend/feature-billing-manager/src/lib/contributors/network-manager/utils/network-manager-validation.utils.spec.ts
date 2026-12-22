import {
  formatRulePort,
  interfaceMatches,
  ipv6ToBytes,
  isValidationError,
  normalizeAddress,
  normalizeFirewallRule,
  normalizeMasquerade,
  normalizeRoute,
  parseCidr,
  parsePortRange,
  ruleAllowsProtectedPort,
  ruleBlocksProtectedPort,
  validateInterfaceName,
  validateRuleComment,
  validateRuleInterface,
  type NetworkFirewallRuleSpec,
} from './network-manager-validation.utils';

function value<T>(result: { value: T } | { error: string }): T {
  if (isValidationError(result)) throw new Error(result.error);

  return result.value;
}

describe('network-manager-validation.utils', () => {
  describe('parseCidr', () => {
    it('normalizes networks and bare addresses', () => {
      expect(value(parseCidr('10.0.0.0/8')).cidr).toBe('10.0.0.0/8');
      expect(value(parseCidr('203.0.113.7')).cidr).toBe('203.0.113.7/32');
      expect(value(parseCidr('2001:DB8::/32'))).toEqual({
        address: '2001:db8::',
        prefixLength: 32,
        family: 'ipv6',
        cidr: '2001:db8::/32',
      });
    });

    it('rejects host bits unless allowed', () => {
      expect(isValidationError(parseCidr('10.0.0.1/8'))).toBe(true);
      expect(isValidationError(parseCidr('2001:db8::1/32'))).toBe(true);
      expect(value(parseCidr('10.0.0.1/8', { allowHostBits: true })).cidr).toBe('10.0.0.1/8');
    });

    it.each(['10.0.0.0/33', '10.0.0.0/-1', 'example.com', '10.0.0.0/8/1', '10.0.0.0/8;id', '$(id)', '', ' ', '::/129'])(
      'rejects %p',
      (input) => {
        expect(isValidationError(parseCidr(input))).toBe(true);
      },
    );
  });

  it('expands IPv6 addresses', () => {
    expect(ipv6ToBytes('::1')).toEqual([...Array(15).fill(0), 1]);
    expect(ipv6ToBytes('::ffff:10.0.0.1')).toEqual([...Array(10).fill(0), 0xff, 0xff, 10, 0, 0, 1]);
    expect(ipv6ToBytes('1:2:3:4:5:6:7:8:9')).toBeNull();
    expect(ipv6ToBytes('1::2::3')).toBeNull();
    expect(ipv6ToBytes('64:ff9b::192.0.2.33')).toEqual([0, 0x64, 0xff, 0x9b, ...Array(8).fill(0), 192, 0, 2, 33]);
    // Linear on hostile input (formerly a polynomial regex): long digit runs finish at once and stay invalid.
    expect(ipv6ToBytes(`::${'0'.repeat(50_000)}.`)).toBeNull();
  });

  it('parses ports and ranges', () => {
    expect(value(parsePortRange('80'))).toEqual({ from: 80, to: 80 });
    expect(value(parsePortRange('8000-8100'))).toEqual({ from: 8000, to: 8100 });
    expect(value(parsePortRange('8000:8100'))).toEqual({ from: 8000, to: 8100 });
    expect(value(parsePortRange(''))).toBeNull();
    expect(value(parsePortRange(443))).toEqual({ from: 443, to: 443 });
    expect(isValidationError(parsePortRange('0'))).toBe(true);
    expect(isValidationError(parsePortRange('65536'))).toBe(true);
    expect(isValidationError(parsePortRange('90-80'))).toBe(true);
    expect(isValidationError(parsePortRange('80;rm -rf /'))).toBe(true);
  });

  it('validates comments and interface names', () => {
    expect(value(validateRuleComment('  Web   server (Nginx) '))).toBe('Web server (Nginx)');
    expect(value(validateRuleComment('Zugang für Büro'))).toBe('Zugang für Büro');
    expect(isValidationError(validateRuleComment("x' ; reboot ; '"))).toBe(true);
    expect(isValidationError(validateRuleComment('a"b'))).toBe(true);
    expect(isValidationError(validateRuleComment('$(id)'))).toBe(true);
    expect(isValidationError(validateRuleComment('x'.repeat(65)))).toBe(true);
    expect(value(validateInterfaceName('enp7s0'))).toBe('enp7s0');
    expect(value(validateInterfaceName('eth0.100'))).toBe('eth0.100');
    expect(isValidationError(validateInterfaceName('eth0;id'))).toBe(true);
    expect(isValidationError(validateInterfaceName('../x'))).toBe(true);
    expect(isValidationError(validateInterfaceName('averyveryverylongname'))).toBe(true);
  });

  describe('normalizeFirewallRule', () => {
    it('normalizes a port rule', () => {
      expect(value(normalizeFirewallRule({ action: 'allow', protocol: 'tcp', port: '443', comment: 'HTTPS' }))).toEqual(
        {
          action: 'allow',
          protocol: 'tcp',
          portFrom: 443,
          portTo: 443,
          source: null,
          family: 'both',
          comment: 'HTTPS',
        },
      );
    });

    it('takes the family from the source and treats /0 as any source', () => {
      expect(
        value(normalizeFirewallRule({ action: 'deny', protocol: 'udp', port: '53', source: '192.0.2.0/24' })),
      ).toMatchObject({
        source: '192.0.2.0/24',
        family: 'ipv4',
      });
      expect(value(normalizeFirewallRule({ action: 'allow', protocol: 'any', source: '0.0.0.0/0' }))).toMatchObject({
        source: null,
        family: 'ipv4',
      });
    });

    it('rejects invalid combinations', () => {
      expect(isValidationError(normalizeFirewallRule({ action: 'accept', protocol: 'tcp' }))).toBe(true);
      expect(isValidationError(normalizeFirewallRule({ action: 'allow', protocol: 'icmp', port: '80' }))).toBe(true);
      expect(isValidationError(normalizeFirewallRule({ action: 'allow', protocol: 'any', port: '80' }))).toBe(true);
      expect(
        isValidationError(
          normalizeFirewallRule({ action: 'allow', protocol: 'tcp', source: '10.0.0.0/8', family: 'ipv6' }),
        ),
      ).toBe(true);
      expect(isValidationError(normalizeFirewallRule({ action: 'allow', protocol: 'sctp' }))).toBe(true);
    });
  });

  it('detects rules that block or open protected ports', () => {
    const rule = (overrides: Partial<NetworkFirewallRuleSpec>): NetworkFirewallRuleSpec => ({
      action: 'deny',
      protocol: 'tcp',
      portFrom: 20,
      portTo: 30,
      source: null,
      family: 'both',
      comment: '',
      ...overrides,
    });

    expect(ruleBlocksProtectedPort(rule({}), [22, 17443])).toBe(true);
    expect(ruleBlocksProtectedPort(rule({ source: '10.0.0.0/8' }), [22])).toBe(true);
    expect(ruleBlocksProtectedPort(rule({ portFrom: null, portTo: null, protocol: 'any' }), [22])).toBe(true);
    expect(ruleBlocksProtectedPort(rule({ protocol: 'udp' }), [22])).toBe(false);
    expect(ruleBlocksProtectedPort(rule({ portFrom: 80, portTo: 80 }), [22])).toBe(false);
    expect(ruleBlocksProtectedPort(rule({ action: 'allow' }), [22])).toBe(false);
    expect(ruleAllowsProtectedPort(rule({ action: 'allow' }), [22])).toBe(true);
    expect(ruleAllowsProtectedPort(rule({ action: 'allow', source: '10.0.0.0/8' }), [22])).toBe(false);
    expect(formatRulePort(rule({}))).toBe('20-30');
    expect(formatRulePort(rule({ portFrom: 80, portTo: 80 }))).toBe('80');
  });

  it('normalizes routes', () => {
    expect(value(normalizeRoute({ destination: '10.10.0.0/16', gateway: '10.0.0.1', metric: 100 }))).toEqual({
      destination: '10.10.0.0/16',
      gateway: '10.0.0.1',
      interface: null,
      metric: 100,
      family: 'ipv4',
    });
    expect(isValidationError(normalizeRoute({ destination: '0.0.0.0/0', gateway: '10.0.0.1' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16', gateway: '2001:db8::1' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16', interface: 'eth0 && id' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16', gateway: '10.0.0.1', metric: -1 }))).toBe(
      true,
    );
  });

  it('normalizes addresses and NAT rules', () => {
    expect(value(normalizeAddress({ interface: 'eth0', address: '203.0.113.10' }))).toEqual({
      interface: 'eth0',
      address: '203.0.113.10/32',
      family: 'ipv4',
    });
    expect(value(normalizeAddress({ interface: 'eth0', address: '10.0.0.5/24' })).address).toBe('10.0.0.5/24');
    expect(isValidationError(normalizeAddress({ interface: 'lo', address: '10.0.0.5' }))).toBe(true);
    expect(isValidationError(normalizeAddress({ interface: 'eth0', address: '0.0.0.0' }))).toBe(true);
    expect(value(normalizeMasquerade({ interface: 'eth0', source: '10.0.0.0/16' }))).toEqual({
      interface: 'eth0',
      source: '10.0.0.0/16',
      family: 'ipv4',
    });
    expect(isValidationError(normalizeMasquerade({ interface: 'eth0', source: '10.0.0.1/16' }))).toBe(true);
  });

  describe('interfaces, chains, destinations, gre / esp', () => {
    function error(result: { value: unknown } | { error: string }): string {
      return isValidationError(result) ? result.error : '';
    }

    it('keeps plain input rules in the stored shape of earlier rows', () => {
      expect(value(normalizeFirewallRule({ action: 'allow', protocol: 'tcp', port: '443' }))).toEqual({
        action: 'allow',
        protocol: 'tcp',
        portFrom: 443,
        portTo: 443,
        source: null,
        family: 'both',
        comment: '',
      });
    });

    it('lets customers set an exact incoming interface and a destination on input rules', () => {
      expect(
        value(
          normalizeFirewallRule({
            action: 'allow',
            protocol: 'tcp',
            port: '5432',
            inInterface: 'enp7s0',
            source: '10.0.0.0/16',
            destination: '10.0.0.2',
          }),
        ),
      ).toEqual({
        action: 'allow',
        protocol: 'tcp',
        portFrom: 5432,
        portTo: 5432,
        source: '10.0.0.0/16',
        family: 'ipv4',
        comment: '',
        chain: 'input',
        inInterface: 'enp7s0',
        outInterface: null,
        destination: '10.0.0.2/32',
      });
    });

    it('reserves the forward chain, outgoing interfaces and wildcards for modules', () => {
      expect(error(normalizeFirewallRule({ action: 'allow', protocol: 'any', chain: 'forward' }))).toBe(
        'Forward rules are not supported',
      );
      expect(error(normalizeFirewallRule({ action: 'allow', protocol: 'any', inInterface: 'dic-*' }))).toBe(
        'Interface wildcards are not supported',
      );
      expect(
        error(normalizeFirewallRule({ action: 'allow', protocol: 'any', chain: 'input', outInterface: 'eth0' })),
      ).toBe('An outgoing interface needs the forward chain');
      expect(
        value(
          normalizeFirewallRule(
            { action: 'allow', protocol: 'any', chain: 'forward', inInterface: 'dic-+', outInterface: 'dic-*' },
            { scope: 'module' },
          ),
        ),
      ).toMatchObject({ chain: 'forward', inInterface: 'dic-*', outInterface: 'dic-*', destination: null });
      expect(
        error(
          normalizeFirewallRule(
            { action: 'allow', protocol: 'any', chain: 'input', outInterface: 'eth0' },
            { scope: 'module' },
          ),
        ),
      ).toBe('An outgoing interface needs the forward chain');
      expect(error(normalizeFirewallRule({ action: 'allow', chain: 'output' }, { scope: 'module' }))).toBe(
        'chain must be one of input, forward',
      );
    });

    it('validates interface names (no shell metacharacters, no loopback, wildcard prefix length)', () => {
      expect(value(validateRuleInterface('dic-+', { allowWildcard: true }))).toBe('dic-*');
      expect(value(validateRuleInterface('eth0'))).toBe('eth0');
      expect(error(validateRuleInterface('lo'))).toContain('loopback');
      expect(error(validateRuleInterface('eth0;reboot'))).toBe('Invalid interface name');
      expect(error(validateRuleInterface('"dic-*"', { allowWildcard: true }))).toBe('Invalid interface name');
      expect(error(validateRuleInterface('abcdefghijklmno*', { allowWildcard: true }))).toBe('Invalid interface name');
      expect(error(validateRuleInterface('*', { allowWildcard: true }))).toBe('Invalid interface name');
      expect(interfaceMatches('dic-*', 'dic-0a1b2c3d')).toBe(true);
      expect(interfaceMatches('dic-*', 'eth0')).toBe(false);
      expect(interfaceMatches('eth0', 'eth0')).toBe(true);
      expect(interfaceMatches(null, 'eth0')).toBe(true);
    });

    it('accepts gre and esp without ports and checks source / destination families', () => {
      expect(value(normalizeFirewallRule({ action: 'allow', protocol: 'gre', source: '198.51.100.7' }))).toMatchObject({
        protocol: 'gre',
        source: '198.51.100.7/32',
        family: 'ipv4',
      });
      expect(error(normalizeFirewallRule({ action: 'allow', protocol: 'esp', port: '500' }))).toBe(
        'Ports need the protocol tcp or udp',
      );
      expect(
        error(normalizeFirewallRule({ action: 'allow', protocol: 'any', source: '10.0.0.0/8', destination: '::1' })),
      ).toBe('Source and destination must be of the same family');
      expect(
        error(normalizeFirewallRule({ action: 'allow', protocol: 'any', destination: '::1', family: 'ipv4' })),
      ).toBe('family does not match the destination');
      expect(
        value(normalizeFirewallRule({ action: 'allow', protocol: 'any', destination: '0.0.0.0/0' })).destination ??
          null,
      ).toBeNull();
      expect(error(normalizeFirewallRule({ action: 'allow', protocol: 'sctp' }))).toContain('gre, esp');
    });

    it('protects SSH only on the primary interface and never in the forward chain', () => {
      const deny: NetworkFirewallRuleSpec = {
        action: 'deny',
        protocol: 'tcp',
        portFrom: 22,
        portTo: 22,
        source: null,
        family: 'both',
        comment: '',
      };

      expect(ruleBlocksProtectedPort(deny, [22], 'eth0')).toBe(true);
      expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'eth0' }, [22], 'eth0')).toBe(true);
      expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'eth*' }, [22], 'eth0')).toBe(true);
      expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'enp7s0' }, [22], 'eth0')).toBe(false);
      // Unknown primary interface: conservative.
      expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'enp7s0' }, [22], null)).toBe(true);
      expect(ruleBlocksProtectedPort({ ...deny, chain: 'forward' }, [22], 'eth0')).toBe(false);
      expect(ruleAllowsProtectedPort({ ...deny, action: 'allow', inInterface: 'enp7s0' }, [22])).toBe(false);
    });
  });
});
