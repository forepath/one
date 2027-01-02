import { createHash } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

import {
  ANTIVIRUS_CONFIG_SCANNER_MODE,
  ANTIVIRUS_MAX_SCAN_PATHS,
  ANTIVIRUS_SCANNER_MODES,
  ANTIVIRUS_SCAN_PATH_MAX_LENGTH,
  ANTIVIRUS_SCAN_PATH_PATTERN,
  type AntivirusScannerModeSetting,
} from '../constants/antivirus.constants';
import { type AntivirusActionResponseDto, type AntivirusScanDto } from '../dto/antivirus.dto';
import { AntivirusScanEntity } from '../entities/antivirus-scan.entity';
import type { AntivirusScanStatus } from '../types/antivirus-scan.types';

import { type AntivirusHostScan } from './antivirus-parse.utils';

/**
 * Validates and normalizes scan paths: absolute, safe character set, no `.` / `..` segments, at most 16, deduplicated.
 * Returns an empty list for "whole system" (`/` included).
 */
export function normalizeAntivirusScanPaths(paths: readonly string[] | undefined): string[] {
  const result: string[] = [];

  for (const raw of paths ?? []) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';

    if (
      !trimmed ||
      trimmed.length > ANTIVIRUS_SCAN_PATH_MAX_LENGTH ||
      !ANTIVIRUS_SCAN_PATH_PATTERN.test(trimmed) ||
      trimmed.split('/').some((segment) => segment === '.' || segment === '..')
    ) {
      throw new BadRequestException('Scan paths must be absolute paths without . or .. segments');
    }

    const normalized = trimmed.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');

    if (normalized === '/') {
      return [];
    }

    if (!result.includes(normalized)) {
      result.push(normalized);
    }
  }

  if (result.length > ANTIVIRUS_MAX_SCAN_PATHS) {
    throw new BadRequestException(`At most ${ANTIVIRUS_MAX_SCAN_PATHS} scan paths are allowed`);
  }

  return result;
}

/**
 * Scanner mode for an install: the LIVE catalog add-on default (admins set it; order-time snapshots are never read, so
 * customers cannot pick it at order time), else `auto`. The per-service choice from the tab wins once the server has
 * one (the install keeps an existing `/etc/decabill/antivirus/scanner-mode`).
 */
export function resolveAntivirusScannerModeSetting(
  catalogDefaults: Record<string, unknown> | null | undefined,
): AntivirusScannerModeSetting {
  const candidate = catalogDefaults?.[ANTIVIRUS_CONFIG_SCANNER_MODE];
  const value = typeof candidate === 'string' ? candidate.trim().toLowerCase() : '';

  return (ANTIVIRUS_SCANNER_MODES as readonly string[]).includes(value)
    ? (value as AntivirusScannerModeSetting)
    : 'auto';
}

/**
 * Stable finding id (same scan, position and path: same id, whoever stores the findings), in UUID version 4 format
 * so the routes' `ParseUUIDPipe({ version: '4' })` accepts it.
 */
export function antivirusFindingId(scanId: string, index: number, path: string): string {
  const hex = createHash('sha256').update(`${scanId}:${index}:${path}`).digest('hex');
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Result status of a finished host scan (clamscan / clamdscan: 0 clean, 1 infected, 2 errors). */
export function resolveAntivirusScanStatus(scan: Pick<AntivirusHostScan, 'state' | 'exitCode' | 'infectedFiles'>): {
  status: AntivirusScanStatus;
  warnings: boolean;
} {
  if (scan.state !== 'exited') {
    return { status: 'failed', warnings: false };
  }

  if (scan.exitCode === 0 || scan.exitCode === 1) {
    return { status: 'completed', warnings: false };
  }

  if (scan.exitCode === 143) {
    return { status: 'canceled', warnings: false };
  }

  // Errors (unreadable files) after a complete run: the summary was printed.
  if (scan.exitCode === 2 && scan.infectedFiles !== null) {
    return { status: 'completed', warnings: true };
  }

  return { status: 'failed', warnings: false };
}

/** A scan as the API shows it. */
export function toScanDto(scan: AntivirusScanEntity): AntivirusScanDto {
  return {
    id: scan.id,
    kind: scan.kind,
    paths: scan.paths ?? [],
    status: scan.status,
    startedAt: scan.startedAt.toISOString(),
    finishedAt: scan.finishedAt ? scan.finishedAt.toISOString() : null,
    scannedFiles: scan.scannedFiles,
    infectedFiles: scan.infectedFiles,
    warnings: scan.warnings,
  };
}

export function actionResponse(action: string): AntivirusActionResponseDto {
  return { ok: true, action, performedAt: new Date().toISOString() };
}

/** Output shown in the console: CR normalized, control characters removed, capped. */
export function sanitizeAntivirusOutput(raw: string | undefined): string {
  return (
    (raw ?? '')
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
      .slice(-16_000)
  );
}

export function hasControlCharacters(value: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u001f\u007f]/.test(value);
}

/** Admin flag value: `true`, `1` or `yes` (case-insensitive). */
export function isTruthy(value: unknown): boolean {
  return value === true || (typeof value === 'string' && ['true', '1', 'yes'].includes(value.trim().toLowerCase()));
}
