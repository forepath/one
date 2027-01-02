import { AdminFileManagerView } from '@decabill/files-api';
import type { FileStorageScope as FileStorageScopeType } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException } from '@nestjs/common';

import { ADMIN_FILE_MANAGER_STRUCTURAL_CHILDREN, FILE_SCOPES_BY_SEGMENT } from '../constants/file-explorer.constants';
import type { NormalizedAdminFilePath } from '../types/file-explorer.types';

/**
 * Returns fixed structural child folder names for a virtual path, or null when the path
 * is outside the static layout (only DB-derived entries apply).
 * For unified view, `parts[0]` is the tenant id and is skipped.
 */
export function structuralChildrenForPath(parts: string[], view: AdminFileManagerView): readonly string[] | null {
  // Unified root lists tenant folders from the allow-set, not customer/supplier/export.
  if (view === AdminFileManagerView.UNIFIED && parts.length === 0) {
    return null;
  }

  const relativeParts = view === AdminFileManagerView.UNIFIED ? parts.slice(1) : parts;
  const key = relativeParts.join('/');

  return ADMIN_FILE_MANAGER_STRUCTURAL_CHILDREN[key] ?? null;
}

/**
 * Normalize and validate a virtual admin file path.
 * Rejects traversal, absolute paths, and null bytes.
 */
export function normalizeAdminFilePath(rawPath?: string | null): NormalizedAdminFilePath {
  const input = (rawPath ?? '').trim();

  if (input.includes('\0')) {
    throw new BadRequestException('Invalid path');
  }

  if (input.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(input)) {
    throw new BadRequestException('Invalid path');
  }

  const parts = input
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== '.');

  if (parts.some((part) => part === '..')) {
    throw new BadRequestException('Invalid path');
  }

  return {
    path: parts.join('/'),
    parts,
  };
}

export function resolveScopeFromSegment(segment: string): FileStorageScopeType | null {
  return FILE_SCOPES_BY_SEGMENT[segment] ?? null;
}

/** Resolve scope from a path prefix (supports nested segments like customer/invoices). */
export function resolveScopeFromPathParts(parts: string[]): FileStorageScopeType | null {
  if (parts.length >= 2) {
    const two = `${parts[0]}/${parts[1]}`;
    const scope = FILE_SCOPES_BY_SEGMENT[two];

    if (scope) {
      return scope;
    }
  }

  if (parts.length >= 1) {
    return FILE_SCOPES_BY_SEGMENT[parts[0]] ?? null;
  }

  return null;
}

export function buildTenantVirtualPath(scopeSegment: string, storageKey: string): string {
  return `${scopeSegment}/${storageKey.replace(/\\/g, '/')}`;
}

export function buildUnifiedVirtualPath(tenantId: string, scopeSegment: string, storageKey: string): string {
  return `${tenantId}/${buildTenantVirtualPath(scopeSegment, storageKey)}`;
}

export function isAdminFileManagerView(value: string | undefined): value is AdminFileManagerView {
  return value === AdminFileManagerView.TENANT || value === AdminFileManagerView.UNIFIED;
}

export function guessContentType(fileName: string): string | undefined {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.pdf')) return 'application/pdf';

  if (lower.endsWith('.zip')) return 'application/zip';

  if (lower.endsWith('.csv')) return 'text/csv';

  if (lower.endsWith('.xml')) return 'application/xml';

  if (lower.endsWith('.json')) return 'application/json';

  if (lower.endsWith('.png')) return 'image/png';

  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';

  return undefined;
}
