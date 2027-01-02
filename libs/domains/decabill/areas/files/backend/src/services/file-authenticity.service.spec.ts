import { FILE_VERIFY_MAX_BYTES } from '@decabill/files-api';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import type { StoredFileEntity } from '../entities/stored-file.entity';
import { createSignatures, createStoredFile, TEST_FILE_ID } from '../testing/stored-files.testing';
import { applyContentHashes } from '../utils/stored-file-row.utils';

import { FileAuthenticityService } from './file-authenticity.service';

describe('FileAuthenticityService', () => {
  const buffer = Buffer.from('pdf');
  const signatures = createSignatures();
  const storedFiles = { listByContentSha256: jest.fn() };
  const views = { filterReadable: (rows: StoredFileEntity[]) => rows.filter(({ tenantId }) => tenantId === 'default') };
  const service = new FileAuthenticityService(storedFiles as never, signatures, views as never);
  const fileOf = (tenantId: string, signed = true): StoredFileEntity => {
    const row = createStoredFile({ tenantId });

    applyContentHashes(row, buffer);

    if (signed) signatures.sign(row);

    return row;
  };

  it('cannot check anything without a key', async () => {
    const disabled = new FileAuthenticityService(
      storedFiles as never,
      createSignatures({ secret: null }),
      views as never,
    );

    await expect(disabled.verifyUploadedFile({ buffer })).resolves.toEqual({ verdict: 'signing_disabled' });
  });

  it('needs a file of a sensible size', async () => {
    await expect(service.verifyUploadedFile()).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.verifyUploadedFile({ buffer, size: FILE_VERIFY_MAX_BYTES + 1 })).rejects.toBeInstanceOf(
      PayloadTooLargeException,
    );
  });

  it.each([
    ['authentic', [fileOf('default', false), fileOf('default')]],
    ['unsigned', [fileOf('default', false)]],
    ['unknown', []],
    ['unknown', [fileOf('acme')]],
  ])('answers %s', async (verdict, rows) => {
    storedFiles.listByContentSha256.mockResolvedValue(rows);

    const result = await service.verifyUploadedFile({ buffer });

    expect(result).toMatchObject({ verdict, contentSha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(result.match?.virtualPath).toBe(verdict === 'unknown' ? undefined : 'customer/invoices/sub/a.pdf');
  });

  it('finds the signed file of a tenant for other areas', async () => {
    storedFiles.listByContentSha256.mockResolvedValue([fileOf('acme'), fileOf('default', false)]);

    await expect(service.checkContent('acme', buffer)).resolves.toMatchObject({
      file: { id: TEST_FILE_ID, tenantId: 'acme', signed: true },
    });
    await expect(service.checkContent('default', buffer)).resolves.toMatchObject({ file: null });
  });
});
