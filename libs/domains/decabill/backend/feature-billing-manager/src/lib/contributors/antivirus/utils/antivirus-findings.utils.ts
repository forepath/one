import type { AntivirusScanEntity } from '../entities/antivirus-scan.entity';

type FindingScan = Pick<AntivirusScanEntity, 'status' | 'paths' | 'startedAt' | 'findings'>;

/**
 * Open findings of a service: findings still `detected` (not quarantined, deleted or gone; a restored file counts again)
 * of finished scans. A later completed full-system scan supersedes the findings of earlier scans: it would have found
 * a file that is still there again (as a new finding of its own). Kept in line with the action center query
 * (`decabill.services.antivirus_threats`).
 */
export function countOpenAntivirusFindings(scans: readonly FindingScan[]): number {
  const latestFullScan = scans
    .filter((scan) => scan.status === 'completed' && (scan.paths ?? []).length === 0)
    .reduce<number | null>((latest, scan) => {
      const at = new Date(scan.startedAt).getTime();

      return latest === null || at > latest ? at : latest;
    }, null);

  return scans
    .filter((scan) => scan.status !== 'running')
    .filter((scan) => latestFullScan === null || new Date(scan.startedAt).getTime() >= latestFullScan)
    .reduce((count, scan) => count + (scan.findings ?? []).filter((finding) => finding.state === 'detected').length, 0);
}
