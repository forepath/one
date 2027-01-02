import { type Signal, signal, type WritableSignal } from '@angular/core';
import type { SigningKeyResponse } from '@decabill/signing-api';

import type { SigningKeysFacade } from '../state/signing-keys/signing-keys.facade';

export function createTestKey(values: Partial<SigningKeyResponse> = {}): SigningKeyResponse {
  return {
    id: 'k1',
    kind: 'platform_seal',
    ownerType: 'tenant',
    ownerId: null,
    algorithm: 'RSA-3072',
    subjectName: 'CN=Platform seal',
    fingerprint: 'AB:CD:EF',
    certificateSerial: '01',
    notBefore: '2026-01-01T00:00:00Z',
    notAfter: '2028-01-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    retiredAt: null,
    ...values,
  };
}

/** Values that tests can set, and calls that they can check. */
type Fake<T> = {
  [Name in keyof T]: T[Name] extends Signal<infer Value>
    ? WritableSignal<Value>
    : T[Name] extends (...values: infer Values) => infer Result
      ? jest.Mock<Result, Values>
      : never;
};

export function createTestKeysFacade(): Fake<SigningKeysFacade> {
  return {
    keys: signal<SigningKeyResponse[]>([]),
    total: signal(0),
    isLoading: signal(false),
    isRotating: signal(false),
    isDownloadingRoots: signal(false),
    error: signal<string | null>(null),
    loadKeys: jest.fn(),
    reloadKeys: jest.fn(),
    rotatePlatformKey: jest.fn(),
    downloadRootCertificates: jest.fn(),
  };
}
