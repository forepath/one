import { buildIpsTable } from './ips-table.utils';

describe('table of IDS / IPS', () => {
  it('blocks after connection tracking, only in the original direction, after the allowlist', () => {
    const lines = buildIpsTable(['198.51.100.7/32', '::1/128']).split('\n');
    const at = (text: string) => lines.findIndex((line) => line.includes(text));

    expect(at('hook prerouting priority -150; policy accept')).toBeGreaterThan(0);
    expect(at('ct direction reply accept')).toBeGreaterThan(at('flush chain'));
    expect(at('ip saddr @ignore4 accept')).toBeLessThan(at('@sshd4 counter drop'));
    expect(at('ip6 saddr @ignore6 accept')).toBeLessThan(at('@sshd4 counter drop'));
    expect(lines.filter((line) => line.endsWith('drop')).every((line) => line.includes('ct direction original'))).toBe(
      true,
    );
    expect(lines).toContain('add element inet decabill_ips ignore4 { 198.51.100.7/32 }');
    // Loading the file again must not lose blocked addresses.
    expect(lines.filter((line) => /flush set|delete/.test(line)).every((line) => line.includes('ignore'))).toBe(true);
  });

  it('never blocks the tunnels to the other servers of the customer', () => {
    const table = buildIpsTable(
      [],
      [
        { protocol: 'udp', port: 51820, peer: null },
        { protocol: 'udp', port: 4789, peer: '203.0.113.2' },
        { protocol: 'gre', peer: '2001:db8::2' },
        { protocol: 'gre', peer: '2001:db8::2' },
        { protocol: 'gre', peer: '203.0.113.9 accept; flush ruleset' },
        { protocol: 'udp', port: 0, peer: null },
      ],
    );
    const lines = table.split('\n');
    const accepted = lines.filter((line) => /udp dport|gre/.test(line));

    expect(accepted).toEqual([
      'add rule inet decabill_ips prerouting ip saddr 203.0.113.2 udp dport 4789 accept',
      'add rule inet decabill_ips prerouting ip6 saddr 2001:db8::2 meta l4proto gre accept',
      'add rule inet decabill_ips prerouting udp dport 51820 accept',
    ]);
    expect(lines.indexOf(accepted[2])).toBeLessThan(lines.findIndex((line) => line.includes('@sshd4 counter drop')));
    expect(lines.indexOf(accepted[0])).toBeGreaterThan(lines.findIndex((line) => line.includes('flush chain')));
    expect(buildIpsTable([])).not.toMatch(/udp dport|gre/);
  });
});
