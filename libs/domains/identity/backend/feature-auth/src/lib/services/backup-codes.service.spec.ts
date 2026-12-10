import { BACKUP_CODE_COUNT, BackupCodesService, formatBackupCode, normalizeBackupCode } from './backup-codes.service';

describe('backup code helpers', () => {
  it('normalizes case, separators and spaces and rejects ambiguous or wrong-length input', () => {
    expect(normalizeBackupCode('abcde-fghjk')).toBe('ABCDEFGHJK');
    expect(normalizeBackupCode(' ABCDE FGHJK ')).toBe('ABCDEFGHJK');
    expect(normalizeBackupCode('ABCDE-FGHJ')).toBeNull();
    expect(normalizeBackupCode('ABCDE-FGH0K')).toBeNull();
    expect(normalizeBackupCode('123456')).toBeNull();
    expect(normalizeBackupCode(undefined)).toBeNull();
    expect(formatBackupCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
  });
});

describe('BackupCodesService', () => {
  type Row = { userId: string; batchId: string; salt: string; codeHash: string; usedAt: Date | null; createdAt: Date };
  let rows: Row[];
  const repository = {
    findBatch: jest.fn(async (userId: string) => {
      const row = rows.find((r) => r.userId === userId);

      return row ? { batchId: row.batchId, salt: row.salt, createdAt: row.createdAt } : null;
    }),
    countRemaining: jest.fn(async (userId: string) => rows.filter((r) => r.userId === userId && !r.usedAt).length),
    replaceForUser: jest.fn(async (userId: string, batch: { batchId: string; salt: string; codeHashes: string[] }) => {
      rows = rows.filter((r) => r.userId !== userId);
      rows.push(
        ...batch.codeHashes.map((codeHash) => ({
          userId,
          batchId: batch.batchId,
          salt: batch.salt,
          codeHash,
          usedAt: null,
          createdAt: new Date(),
        })),
      );
    }),
    consume: jest.fn(async (userId: string, codeHash: string) => {
      const row = rows.find((r) => r.userId === userId && r.codeHash === codeHash && !r.usedAt);

      if (!row) return false;

      row.usedAt = new Date();

      return true;
    }),
    removeAllForUser: jest.fn(),
  };
  let service: BackupCodesService;

  beforeEach(() => {
    rows = [];
    jest.clearAllMocks();
    service = new BackupCodesService(repository as never);
  });

  it('generates 10 distinct formatted codes and stores only hashes', async () => {
    const codes = await service.generate('u1');

    expect(codes).toHaveLength(BACKUP_CODE_COUNT);
    expect(new Set(codes).size).toBe(BACKUP_CODE_COUNT);
    codes.forEach((code) => expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/));
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.codeHash))).toBe(true);
    expect(rows.some((r) => codes.some((code) => r.codeHash.includes(code)))).toBe(false);
    expect(new Set(rows.map((r) => r.salt)).size).toBe(1);
  });

  it('accepts each code once, in any case and with or without the separator', async () => {
    const [first, second] = await service.generate('u1');

    await expect(service.consume('u1', first.toLowerCase())).resolves.toBe(true);
    await expect(service.consume('u1', first)).resolves.toBe(false);
    await expect(service.consume('u1', second.replace('-', ''))).resolves.toBe(true);
    await expect(service.getState('u1')).resolves.toMatchObject({ remaining: BACKUP_CODE_COUNT - 2 });
  });

  it('rejects codes of other users, malformed input and rotated batches', async () => {
    const [code] = await service.generate('u1');

    await service.generate('u2');
    await expect(service.consume('u2', code)).resolves.toBe(false);
    await expect(service.consume('u1', 'not-a-code')).resolves.toBe(false);
    await service.generate('u1');
    await expect(service.consume('u1', code)).resolves.toBe(false);
  });

  it('reports a user without codes', async () => {
    await expect(service.getState('nobody')).resolves.toEqual({ remaining: 0, generatedAt: null });
    await expect(service.consume('nobody', 'ABCDE-FGHJK')).resolves.toBe(false);
  });
});
