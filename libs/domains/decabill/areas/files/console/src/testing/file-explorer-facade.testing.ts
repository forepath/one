import { type Signal, signal, type WritableSignal } from '@angular/core';
import type { AdminFileVerifyResponse } from '@decabill/files-api';

import type { FileExplorerFacade } from '../state/file-explorer/file-explorer.facade';
import type { FileTreeNode } from '../types/file-tree-node.types';

/** Values that tests can set, and calls that they can check. */
type Fake<T> = {
  [Name in keyof T]: T[Name] extends Signal<infer Value>
    ? WritableSignal<Value>
    : T[Name] extends (...values: infer Values) => infer Result
      ? jest.Mock<Result, Values>
      : never;
};

export function createTestFacade(): Fake<FileExplorerFacade> {
  return {
    view: signal<'tenant' | 'unified'>('tenant'),
    viewTenantId: signal<string | null>('acme'),
    nodes: signal<FileTreeNode[]>([]),
    loadingPath: signal<string | null>(null),
    error: signal<string | null>(null),
    isDownloading: signal(false),
    isVerifying: signal(false),
    verifyResult: signal<AdminFileVerifyResponse | null>(null),
    verifyError: signal<string | null>(null),
    isLookingUp: signal(false),
    lookupError: signal<string | null>(null),
    isLookupSuccessful: signal(false),
    openView: jest.fn(),
    toggleFolder: jest.fn(),
    refresh: jest.fn(),
    reload: jest.fn(),
    download: jest.fn(),
    verifyFile: jest.fn(),
    clearVerifyResult: jest.fn(),
    downloadByDocumentId: jest.fn(),
    clearDocumentIdLookup: jest.fn(),
  };
}
