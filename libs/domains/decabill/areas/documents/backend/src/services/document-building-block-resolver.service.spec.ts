import { DocumentBlockType } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DocumentBuildingBlockResolverService } from './document-building-block-resolver.service';

describe('DocumentBuildingBlockResolverService', () => {
  const blocksRepository = {
    listVersionsOfBlocks: jest.fn(async () => [
      { id: 'v2', version: 2, blockId: 'b1', content: { markdown: { en: 'New [[text:party:place]]' } } },
      { id: 'v1', version: 1, blockId: 'b1', content: { markdown: { en: 'Old', de: 'Alt' } } },
      { id: 'w1', version: 1, blockId: 'b2', content: null },
    ]),
  };
  const resolver = new DocumentBuildingBlockResolverService(blocksRepository as never);
  const block = (id: string, buildingBlockId: string) => ({
    id,
    type: DocumentBlockType.BUILDING_BLOCK,
    buildingBlockId,
    roleMap: { party: 'client' },
  });

  it('uses the newest published version with the roles of the document', async () => {
    const blocks = [block('x', 'b1'), block('y', 'b2'), block('z', 'b3')] as never[];
    const resolved = await runWithTenantId('tenant-1', () => resolver.resolve({ roles: [], blocks }, 'en'));

    expect(resolved.markdownFor(blocks[0])).toBe('New [[text:client:x_place]]');
    expect(resolved.versionFor(blocks[0])).toMatchObject({ versionId: 'v2', version: 2 });
    expect(resolved.markdownFor(blocks[1])).toBeUndefined();
    expect(resolved.problems).toEqual([
      { blockId: 'y', buildingBlockId: 'b2', problem: 'missing_language' },
      { blockId: 'z', buildingBlockId: 'b3', problem: 'not_published' },
    ]);
  });

  it('asks nothing without building blocks', async () => {
    blocksRepository.listVersionsOfBlocks.mockClear();
    await expect(resolver.latestVersions([])).resolves.toEqual(new Map());
    expect(blocksRepository.listVersionsOfBlocks).not.toHaveBeenCalled();
  });
});
