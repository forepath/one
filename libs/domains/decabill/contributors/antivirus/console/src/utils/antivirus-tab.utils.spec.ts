import {
  filterScans,
  formatBytes,
  formatCount,
  isTimeOfDay,
  parseChecksPerDay,
  parseScanPaths,
  scanStatusTone,
  signatureState,
} from './antivirus-tab.utils';

describe('antivirus-tab.utils', () => {
  it('rates signature freshness', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');

    expect(signatureState(null, now)).toBe('missing');
    expect(signatureState({ signaturesUpdatedAt: '2026-12-21T06:00:00Z' } as never, now)).toBe('current');
    expect(signatureState({ signaturesUpdatedAt: '2026-12-10T06:00:00Z' } as never, now)).toBe('outdated');
  });

  it('maps scan results to badge tones', () => {
    expect(scanStatusTone({ status: 'completed', infectedFiles: 0 })).toBe('success');
    expect(scanStatusTone({ status: 'completed', infectedFiles: 2 })).toBe('danger');
    expect(scanStatusTone({ status: 'running', infectedFiles: 0 })).toBe('info');
    expect(scanStatusTone({ status: 'canceled', infectedFiles: 0 })).toBe('neutral');
  });

  it('validates scan paths like the API', () => {
    expect(parseScanPaths('/srv\n\n /var/www \n/srv')).toEqual({ paths: ['/srv', '/var/www'], error: null });
    expect(parseScanPaths('relative').error).toBe('invalid');
    expect(parseScanPaths('/a b').error).toBe('invalid');
    expect(parseScanPaths('/srv/../etc').error).toBe('invalid');
    expect(parseScanPaths(Array.from({ length: 17 }, (_, i) => `/p${i}`).join('\n')).error).toBe('tooMany');
  });

  it('formats bytes and filters scans', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KiB');
    expect(formatBytes(null)).toBe('-');

    const scans = [{ id: 'a' }, { id: 'b' }] as never[];

    expect(filterScans(scans, 'B', (scan: { id: string }) => scan.id)).toEqual([{ id: 'b' }]);
    expect(filterScans(scans, '  ', () => '')).toHaveLength(2);
  });

  it('reads the number of checks per day', () => {
    expect(parseChecksPerDay('')).toBeUndefined();
    expect(parseChecksPerDay('24')).toBe(24);

    for (const value of ['0', '51', '1.5', 'many']) expect(parseChecksPerDay(value)).toBeNull();
  });

  it('accepts times of a day only', () => {
    expect(['00:00', '23:59'].every(isTimeOfDay)).toBe(true);
    expect(['24:00', '3:00', '12:60', ''].some(isTimeOfDay)).toBe(false);
  });

  it('writes numbers in the format of the language', () => {
    expect(formatCount(1234, 'de')).toBe('1.234');
    expect(formatCount(null, 'de')).toBe('-');
  });
});
