import { DocumentBlockType, type TemplateDefinition } from '@decabill/documents-api';

import { DocumentTemplateArchiveService } from './document-template-archive.service';

const BLOCK_ID = '44444444-4444-4444-8444-444444444444';
const definition = {
  languages: ['en', 'de'],
  title: { en: 'NDA', de: 'NDA' },
  roles: [],
  blocks: [{ id: 'b1', type: DocumentBlockType.BUILDING_BLOCK, buildingBlockId: BLOCK_ID }],
} as unknown as TemplateDefinition;

function setup(blocks: unknown[], versions: unknown[]): DocumentTemplateArchiveService {
  const repository = { listByIds: jest.fn(async () => blocks), listVersionsByIds: jest.fn(async () => versions) };

  return new DocumentTemplateArchiveService(repository as never, {} as never, {} as never, {} as never, {} as never);
}

describe('DocumentTemplateArchiveService', () => {
  it('pins the latest version of every building block', async () => {
    const version = {
      id: 'v1',
      version: 1,
      content: { languages: ['en', 'de'], markdown: { en: 'Text', de: 'Text' } },
    };
    const service = setup([{ id: BLOCK_ID, number: 'BLK-000001', currentVersionId: 'v1' }], [version]);
    const { versions, errors } = await service.pinBuildingBlocks(definition);

    expect(errors).toEqual([]);
    expect(versions.get(BLOCK_ID)).toBe(version);
    expect(service.resolverFor(versions, 'en')(definition.blocks[0] as never)).toBe('Text');
    expect(service.resolverFor(new Map(), 'en')(definition.blocks[0] as never)).toBeUndefined();
  });

  it('says what is missing', async () => {
    await expect(setup([], []).pinBuildingBlocks(definition)).resolves.toMatchObject({
      errors: ['block "b1": building block not found'],
    });
    await expect(
      setup([{ id: BLOCK_ID, number: 'BLK-000001' }], []).pinBuildingBlocks(definition),
    ).resolves.toMatchObject({
      errors: ['block "b1": building block BLK-000001 has no published version'],
    });
    await expect(
      setup(
        [{ id: BLOCK_ID, number: 'BLK-000001', currentVersionId: 'v1' }],
        [{ id: 'v1', version: 1, content: { languages: ['en'] } }],
      ).pinBuildingBlocks(definition),
    ).resolves.toMatchObject({ errors: ['block "b1": building block BLK-000001 has no de variant'] });
  });
});
