import { isValidationError } from './network-addresses.utils';
import {
  normalizeFirewallRule,
  parsePortRange,
  validateInterfaceName,
  validateRuleComment,
  validateRuleInterface,
} from './network-rules.utils';

function value<T>(result: { value: T } | { error: string }): T {
  if (isValidationError(result)) throw new Error(result.error);

  return result.value;
}

describe('rules', () => {
  function error(result: { value: unknown } | { error: string }): string {
    return isValidationError(result) ? result.error : '';
  }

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
    expect(error(normalizeFirewallRule({ action: 'allow', protocol: 'any', destination: '::1', family: 'ipv4' }))).toBe(
      'family does not match the destination',
    );
    expect(
      value(normalizeFirewallRule({ action: 'allow', protocol: 'any', destination: '0.0.0.0/0' })).destination ?? null,
    ).toBeNull();
    expect(error(normalizeFirewallRule({ action: 'allow', protocol: 'sctp' }))).toContain('gre, esp');
  });
});
