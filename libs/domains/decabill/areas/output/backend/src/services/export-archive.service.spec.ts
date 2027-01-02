import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { ExportArchiveService } from './export-archive.service';

describe('ExportArchiveService', () => {
  const fileStorage = { writeFile: jest.fn() };
  const files = { registerFromBuffer: jest.fn(async () => ({ id: `in ${getTenantIdOrDefault()}` })) };
  const signing = { seal: jest.fn(async (content: Buffer) => Buffer.concat([content, Buffer.from('+seal')])) };
  const archive = new ExportArchiveService(fileStorage as never, files as never, signing as never);

  it('keeps the sealed file of the tenant, under a name that cannot leave its folder', async () => {
    const output = { content: Buffer.from('a'), fileName: '../../evil name.csv', contentType: 'text/csv' };
    const { storedFileId, storageKey } = await archive.archive(
      FileStorageScope.accountingExports,
      'acme',
      output,
      new Date('2026-03-05T10:20:30Z'),
    );

    expect(storageKey).toMatch(/^acme\/2026\/20260305-102030-[0-9a-f]{8}-\.\._\.\._evil_name\.csv$/);
    expect(storedFileId).toBe('in acme');
    expect(output.content.toString()).toBe('a+seal');
    expect(signing.seal).toHaveBeenCalledWith(Buffer.from('a'), { tenantId: 'acme' });
    expect(fileStorage.writeFile).toHaveBeenCalledWith('accountingExports', storageKey, output.content);
    expect(files.registerFromBuffer).toHaveBeenCalledWith({
      tenantId: 'acme',
      scope: 'accountingExports',
      storageKey,
      content: output.content,
    });
  });
});
