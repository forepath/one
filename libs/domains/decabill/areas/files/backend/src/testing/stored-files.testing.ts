import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';

import { StoredFileEntity } from '../entities/stored-file.entity';
import { StoredFileSignaturesService } from '../services/stored-file-signatures.service';
import type { StoredFileSigningKey } from '../types/stored-file.types';

export const TEST_SECRET = 'unit-test-signing-secret';

export const TEST_FILE_ID = '11111111-1111-1111-1111-111111111111';

/** An entry of the register without content. */
export function createStoredFile(values: Partial<StoredFileEntity> = {}): StoredFileEntity {
  return Object.assign(new StoredFileEntity(), {
    id: TEST_FILE_ID,
    tenantId: 'default',
    scope: FileStorageScope.customerInvoices,
    storageKey: 'sub/a.pdf',
    longSha: 'abcdef1'.padEnd(40, '0'),
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...values,
  });
}

/** Signs with the first key, otherwise with the single secret. */
export function createSignatures({
  keys = [],
  secret = TEST_SECRET,
  readFile = jest.fn(),
}: { keys?: StoredFileSigningKey[]; secret?: string | null; readFile?: jest.Mock } = {}): StoredFileSignaturesService {
  const config = {
    findSecret: () => keys[0]?.secret ?? secret,
    findCurrentKey: () => keys[0] ?? null,
    findKeyById: (kid: string) => keys.find((key) => key.kid === kid) ?? null,
    findLegacySecret: () => secret,
  };

  return new StoredFileSignaturesService(config as never, { readFile } as never);
}
