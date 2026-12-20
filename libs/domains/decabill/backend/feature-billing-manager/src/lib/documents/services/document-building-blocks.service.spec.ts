import { BadRequestException } from '@nestjs/common';

import type { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import type { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import type { BuildingBlockContent } from '../utils/document-definition.types';

import { DocumentBuildingBlocksService, resolveVersionMarkdown } from './document-building-blocks.service';

const BLOCK_ID = '22222222-2222-4222-8222-222222222222';
const validContent: BuildingBlockContent = {
  languages: ['en', 'de'],
  title: { en: 'Liability', de: 'Haftung' },
  markdown: {
    en: 'Liability is limited. Confirmed: [[initials:a:ok]] {{customer.company}}',
    de: 'Die Haftung ist begrenzt. Bestätigt: [[initials:a:ok]] {{customer.company}}',
  },
  roles: [{ key: 'a', label: { en: 'Party', de: 'Partei' } }],
};

function createService() {
  const blocks = new Map<string, DocumentBuildingBlockEntity>();
  const versions: DocumentBuildingBlockVersionEntity[] = [];
  const repository = {
    create: jest.fn(async (data: Partial<DocumentBuildingBlockEntity>) => {
      const entity = {
        id: BLOCK_ID,
        createdAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
        archivedAt: null,
        ...data,
      } as DocumentBuildingBlockEntity;

      blocks.set(entity.id, entity);

      return entity;
    }),
    save: jest.fn(async (entity: DocumentBuildingBlockEntity) => {
      blocks.set(entity.id, entity);

      return entity;
    }),
    findById: jest.fn(async (id: string) => blocks.get(id) ?? null),
    findByIdOrThrow: jest.fn(async (id: string) => {
      const block = blocks.get(id);

      if (!block) throw new Error('not found');

      return block;
    }),
    withLockedBlock: jest.fn(async (id: string, work: (b: DocumentBuildingBlockEntity, m: unknown) => unknown) =>
      work(blocks.get(id) as DocumentBuildingBlockEntity, {}),
    ),
    createVersion: jest.fn(async (data: Partial<DocumentBuildingBlockVersionEntity>) => {
      const version = {
        id: `00000000-0000-4000-8000-00000000000${versions.length + 1}`,
        tenantId: 't',
        publishedAt: new Date('2026-12-02T00:00:00Z'),
        ...data,
      } as DocumentBuildingBlockVersionEntity;

      versions.push(version);

      return version;
    }),
    findVersion: jest.fn(async (id: string) => versions.find((version) => version.id === id) ?? null),
    listVersions: jest.fn(async () => [...versions].reverse()),
    list: jest.fn(async () => ({ items: [...blocks.values()], total: blocks.size })),
  };
  const numbers = { nextBuildingBlockNumber: jest.fn(async () => ({ number: 'BLK-000001', numberScope: 's' })) };
  const auditLog = { log: jest.fn(async () => undefined) };
  const notifications = { publishDocumentBuildingBlockVersionPublished: jest.fn() };
  const languages = { defaultLanguage: jest.fn(() => 'de') };
  const service = new DocumentBuildingBlocksService(
    repository as never,
    numbers as never,
    auditLog as never,
    notifications as never,
    languages as never,
  );

  return { service, repository, numbers, auditLog, notifications, versions };
}

describe('DocumentBuildingBlocksService', () => {
  it('creates a draft with a BLK number in the default language', async () => {
    const { service } = createService();
    const created = await service.create({ name: 'Liability' }, 'admin-1');

    expect(created.number).toBe('BLK-000001');
    expect(created.content).toEqual({ languages: ['de'], title: { de: 'Liability' }, markdown: { de: '' }, roles: [] });
    expect(created.currentVersion).toBe(0);
    expect(created.hasUnpublishedChanges).toBe(true);
    expect(created.validationErrors.length).toBeGreaterThan(0);
    expect(created.locked).toBe(true);
  });

  it('rejects malformed drafts', async () => {
    const { service } = createService();

    await expect(
      service.create({ name: 'x', content: { languages: ['fr'] } as unknown as BuildingBlockContent }),
    ).rejects.toThrow(BadRequestException);
  });

  it('publishes immutable versions v1, v2 and refuses publishing without changes', async () => {
    const { service, auditLog, notifications, versions } = createService();

    await service.create({ name: 'Liability', content: validContent });

    const v1 = await service.publish(BLOCK_ID, 'admin-1');

    expect(v1.version).toBe(1);
    expect(v1.number).toBe('BLK-000001');
    expect(v1.languages).toEqual(['en', 'de']);
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'document_building_block.publish', level: 'info' }),
    );
    expect(notifications.publishDocumentBuildingBlockVersionPublished).toHaveBeenCalledWith({
      buildingBlockId: BLOCK_ID,
      number: 'BLK-000001',
      version: 1,
      versionId: v1.id,
      languages: ['en', 'de'],
    });

    await expect(service.publish(BLOCK_ID)).rejects.toThrow('no unpublished changes');

    await service.update(BLOCK_ID, {
      content: { ...validContent, markdown: { ...validContent.markdown, en: 'Changed [[initials:a:ok]]' } },
    });

    const v2 = await service.publish(BLOCK_ID, 'admin-1');

    expect(v2.version).toBe(2);
    // v1 stays as published.
    expect(versions[0].content.markdown.en).toContain('Liability is limited');
    expect(versions[1].content.markdown.en).toBe('Changed [[initials:a:ok]]');

    const detail = await service.get(BLOCK_ID);

    expect(detail.currentVersion).toBe(2);
    expect(detail.hasUnpublishedChanges).toBe(false);
    expect(detail.publishedContent?.markdown.en).toBe('Changed [[initials:a:ok]]');
  });

  it('refuses publishing invalid content (fields differ between languages, unknown variables)', async () => {
    const { service } = createService();

    await service.create({
      name: 'Broken',
      content: {
        ...validContent,
        markdown: { en: 'A [[initials:a:ok]] {{unknown.var}}', de: 'B' },
      },
    });

    await expect(service.publish(BLOCK_ID)).rejects.toMatchObject({
      response: { errors: expect.arrayContaining(['fields differ between languages']) },
    });
  });

  it('does not change archived blocks', async () => {
    const { service } = createService();

    await service.create({ name: 'Liability', content: validContent });
    await service.archive(BLOCK_ID);

    await expect(service.update(BLOCK_ID, { name: 'x' })).rejects.toThrow('Archived');
    await expect(service.publish(BLOCK_ID)).rejects.toThrow('Archived');

    await service.unarchive(BLOCK_ID);
    await expect(service.update(BLOCK_ID, { name: 'Renamed' })).resolves.toMatchObject({ name: 'Renamed' });
  });

  it('resolves the latest version markdown per language with mapped roles and prefixed ids', async () => {
    const { service } = createService();

    expect(await service.resolveMarkdown(BLOCK_ID, 'en', { a: 'client' }, 'b1')).toBeNull();

    await service.create({ name: 'Liability', content: validContent });
    await service.publish(BLOCK_ID);

    const resolved = await service.resolveMarkdown(BLOCK_ID, 'de', { a: 'client' }, 'b1');

    expect(resolved).toMatchObject({ version: 1, title: 'Haftung' });
    expect(resolved?.markdown).toBe(
      'Die Haftung ist begrenzt. Bestätigt: [[initials:client:b1_ok]] {{customer.company}}',
    );
  });
});

describe('resolveVersionMarkdown', () => {
  it('returns null for a language the version lacks', () => {
    expect(
      resolveVersionMarkdown(
        { id: 'v', version: 1, content: { ...validContent, languages: ['en'], markdown: { en: 'x' } } },
        'de',
        {},
        'b',
      ),
    ).toBeNull();
  });
});
