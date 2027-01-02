import { type Signal, signal, type WritableSignal } from '@angular/core';
import type { DocumentIdLookupResult, DocumentVerificationResult } from '@decabill/signing-api';

import type { DocumentVerificationFacade } from '../state/document-verification/document-verification.facade';

/** Values that tests can set, and calls that they can check. */
type Fake<T> = {
  [Name in keyof T]: T[Name] extends Signal<infer Value>
    ? WritableSignal<Value>
    : T[Name] extends (...values: infer Values) => infer Result
      ? jest.Mock<Result, Values>
      : never;
};

export function createTestVerificationFacade(): Fake<DocumentVerificationFacade> {
  return {
    isVerifying: signal(false),
    fileResult: signal<DocumentVerificationResult | null>(null),
    fileName: signal<string | null>(null),
    lookupResult: signal<DocumentIdLookupResult | null>(null),
    error: signal<string | null>(null),
    verifyFile: jest.fn(),
    lookup: jest.fn(),
    reset: jest.fn(),
  };
}
