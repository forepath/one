import type { AdminFileManagerEntry } from '@decabill/files-api';

const getName = (path: string): string => path.split('/').pop() ?? path;

export function createTestFolder(path: string): AdminFileManagerEntry {
  return { name: getName(path), path, type: 'directory' };
}

export function createTestFile(path: string, values: Partial<AdminFileManagerEntry> = {}): AdminFileManagerEntry {
  return { name: getName(path), path, type: 'file', ...values };
}
