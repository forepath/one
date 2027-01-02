import { BadRequestException } from '@nestjs/common';

import {
  antivirusFindingId,
  normalizeAntivirusScanPaths,
  resolveAntivirusScannerModeSetting,
  resolveAntivirusScanStatus,
} from './antivirus-scans.utils';

describe('antivirus-scans.utils', () => {
  it('normalizes scan paths', () => {
    expect(normalizeAntivirusScanPaths(['/srv/', '/srv', '//home//a'])).toEqual(['/srv', '/home/a']);
    expect(normalizeAntivirusScanPaths(['/srv', '/'])).toEqual([]);
    expect(() => normalizeAntivirusScanPaths(['/srv/../etc'])).toThrow(BadRequestException);
    expect(() => normalizeAntivirusScanPaths(['relative'])).toThrow(BadRequestException);
    expect(() => normalizeAntivirusScanPaths(['/a;reboot'])).toThrow(BadRequestException);
    expect(() => normalizeAntivirusScanPaths(Array.from({ length: 17 }, (_, i) => `/p${i}`))).toThrow(
      BadRequestException,
    );
  });

  it('resolves scan results from exit codes', () => {
    expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 1, infectedFiles: 1 })).toEqual({
      status: 'completed',
      warnings: false,
    });
    expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 2, infectedFiles: 0 })).toEqual({
      status: 'completed',
      warnings: true,
    });
    expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 2, infectedFiles: null }).status).toBe('failed');
    expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 75, infectedFiles: null }).status).toBe('failed');
    expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 143, infectedFiles: null }).status).toBe('canceled');
    expect(resolveAntivirusScanStatus({ state: 'lost', exitCode: null, infectedFiles: null }).status).toBe('failed');
  });

  it('resolves the scanner mode from catalog defaults only', () => {
    expect(resolveAntivirusScannerModeSetting({ ANTIVIRUS_SCANNER_MODE: 'Daemon' })).toBe('daemon');
    expect(resolveAntivirusScannerModeSetting({ ANTIVIRUS_SCANNER_MODE: 'on-demand' })).toBe('on-demand');
    expect(resolveAntivirusScannerModeSetting({ ANTIVIRUS_SCANNER_MODE: 'bogus' })).toBe('auto');
    expect(resolveAntivirusScannerModeSetting(undefined)).toBe('auto');
  });

  it('gives deterministic finding ids', () => {
    const id = antivirusFindingId('3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f', 3, '/srv/x');

    expect(id).toBe(antivirusFindingId('3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f', 3, '/srv/x'));
    expect(id).not.toBe(antivirusFindingId('3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f', 4, '/srv/x'));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
