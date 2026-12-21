import type { AntivirusFindingState } from '../entities/antivirus-scan.entity';

import { countOpenAntivirusFindings } from './antivirus-findings.utils';

describe('countOpenAntivirusFindings', () => {
  const scan = (
    startedAt: string,
    states: AntivirusFindingState[],
    overrides: Partial<{ status: 'running' | 'completed' | 'failed' | 'canceled'; paths: string[] }> = {},
  ) => ({
    status: overrides.status ?? ('completed' as const),
    paths: overrides.paths ?? [],
    startedAt: new Date(startedAt),
    findings: states.map((state, index) => ({ id: `f-${index}`, path: `/tmp/${index}`, signature: 'Eicar', state })),
  });

  it('counts detected findings of finished scans only', () => {
    expect(
      countOpenAntivirusFindings([
        scan('2026-12-20T10:00:00Z', ['detected', 'quarantined', 'deleted', 'missing'], { paths: ['/srv'] }),
        scan('2026-12-21T10:00:00Z', ['detected'], { status: 'failed', paths: ['/home'] }),
        scan('2026-12-22T10:00:00Z', ['detected'], { status: 'running' }),
      ]),
    ).toBe(2);
    expect(countOpenAntivirusFindings([])).toBe(0);
  });

  it('lets a later completed full scan supersede earlier findings', () => {
    expect(
      countOpenAntivirusFindings([
        scan('2026-12-20T10:00:00Z', ['detected', 'detected']),
        scan('2026-12-21T10:00:00Z', []),
      ]),
    ).toBe(0);
    expect(
      countOpenAntivirusFindings([
        scan('2026-12-20T10:00:00Z', ['detected']),
        scan('2026-12-21T10:00:00Z', ['detected']),
        // A path scan or a failed full scan does not supersede anything.
        scan('2026-12-22T10:00:00Z', [], { paths: ['/var/www'] }),
        scan('2026-12-22T11:00:00Z', [], { status: 'failed' }),
      ]),
    ).toBe(1);
  });
});
