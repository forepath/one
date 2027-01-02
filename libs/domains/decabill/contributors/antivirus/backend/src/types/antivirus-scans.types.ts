import { type AntivirusScanEntity as AntivirusScanRow } from '../entities/antivirus-scan.entity';

/** Result fields written when a scan leaves `running`. */
export type AntivirusScanResult = Pick<
  AntivirusScanRow,
  'status' | 'finishedAt' | 'exitCode' | 'warnings' | 'infectedFiles' | 'scannedFiles'
>;
