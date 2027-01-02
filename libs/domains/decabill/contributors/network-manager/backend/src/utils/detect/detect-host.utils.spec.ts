import { detectOutput, RULE_ID, SS_OUTPUT } from '../../testing/network-detect.testing';

import { parsePendingMarkers, parseSshPorts, parseSsListening, splitDetectSections } from './detect-host.utils';

describe('detection of the host', () => {
  it('splits sections and ignores unknown markers', () => {
    const sections = splitDetectSections(`junk\n@@os\nubuntu 24.04\n@@bogus\nx\n@@docker\nyes\n@@end\n`);

    expect(sections.os).toBe('ubuntu 24.04');
    expect(sections.docker).toBe('yes');
    expect(Object.keys(sections)).toEqual(['os', 'docker']);
    expect(splitDetectSections(detectOutput()).sshd).toBe('22');
  });

  it('parses listening ports', () => {
    const ports = parseSsListening(SS_OUTPUT);

    expect(ports.find((port) => port.port === 22 && port.address === '0.0.0.0')).toEqual({
      protocol: 'tcp',
      port: 22,
      address: '0.0.0.0',
      process: 'sshd',
      public: true,
    });
    expect(ports.find((port) => port.port === 5432)?.public).toBe(false);
    expect(ports.find((port) => port.port === 53)?.public).toBe(false);
    expect(ports.find((port) => port.port === 51820)).toMatchObject({ protocol: 'udp', public: true });
    expect(ports.find((port) => port.port === 17443)?.process).toBe('node');
  });

  it('parses SSH ports with a default', () => {
    expect(parseSshPorts('22\n2222\n')).toEqual([22, 2222]);
    expect(parseSshPorts('')).toEqual([22]);
  });

  it('parses change markers', () => {
    const id = '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e';

    expect(parsePendingMarkers(`${id}.pending\n${RULE_ID}.rolledback\n${id}.confirmed\nfoo.pending\n`)).toEqual({
      pending: [id],
      rolledBack: [RULE_ID],
      confirmed: [id],
    });
  });
});
