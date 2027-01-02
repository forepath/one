import { DocumentBlockType, type TemplateDefinition } from '@decabill/documents-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException } from '@nestjs/common';

import type { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import type { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import type { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import type { DocumentTemplateEntity } from '../entities/document-template.entity';
import { templateArtifactKeys } from '../utils/template-responses.utils';

import { DocumentTemplateArchiveService } from './document-template-archive.service';
import { DocumentTemplatesService } from './document-templates.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: () => 'tenant-1',
}));

const TEMPLATE_ID = '33333333-3333-4333-8333-333333333333';
const BLOCK_ID = '44444444-4444-4444-8444-444444444444';
const BLOCK_VERSION_ID = '55555555-5555-4555-8555-555555555555';
const definition: TemplateDefinition = {
  languages: ['en', 'de'],
  title: { en: 'Service agreement', de: 'Dienstleistungsvertrag' },
  roles: [
    { key: 'client', label: { en: 'Client', de: 'Auftraggeber' } },
    { key: 'contractor', label: { en: 'Contractor', de: 'Auftragnehmer' } },
  ],
  blocks: [
    {
      id: 'intro',
      type: DocumentBlockType.TEXT,
      markdown: {
        en: 'Between {{customer.company}} and {{issuer.name}}. Reference [[text:client:ref?]]',
        de: 'Zwischen {{customer.company}} und {{issuer.name}}. Referenz [[text:client:ref?]]',
      },
    },
    { id: 'liab', type: DocumentBlockType.BUILDING_BLOCK, buildingBlockId: BLOCK_ID, roleMap: { a: 'client' } },
    { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
  ],
};
const blockVersion: DocumentBuildingBlockVersionEntity = {
  id: BLOCK_VERSION_ID,
  tenantId: 'tenant-1',
  blockId: BLOCK_ID,
  version: 3,
  content: {
    languages: ['en', 'de'],
    title: { en: 'Liability', de: 'Haftung' },
    markdown: { en: 'Limited. [[initials:a:ok]]', de: 'Begrenzt. [[initials:a:ok]]' },
    roles: [{ key: 'a', label: { en: 'Party', de: 'Partei' } }],
  },
  publishedByUserId: null,
  publishedAt: new Date('2026-12-01T00:00:00Z'),
};

function createService(options: { blockLanguages?: Array<'en' | 'de'> } = {}) {
  const templates = new Map<string, DocumentTemplateEntity>();
  const versions: DocumentTemplateVersionEntity[] = [];
  const repository = {
    create: jest.fn(async (data: Partial<DocumentTemplateEntity>) => {
      const entity = {
        id: TEMPLATE_ID,
        createdAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
        archivedAt: null,
        ...data,
      } as DocumentTemplateEntity;

      templates.set(entity.id, entity);

      return entity;
    }),
    save: jest.fn(async (entity: DocumentTemplateEntity) => {
      templates.set(entity.id, entity);

      return entity;
    }),
    findById: jest.fn(async (id: string) => templates.get(id) ?? null),
    getById: jest.fn(async (id: string) => {
      const template = templates.get(id);

      if (!template) throw new Error('not found');

      return template;
    }),
    withLockedTemplate: jest.fn(async (id: string, work: (t: DocumentTemplateEntity, m: unknown) => unknown) =>
      work(templates.get(id) as DocumentTemplateEntity, {}),
    ),
    createVersion: jest.fn(async (data: Partial<DocumentTemplateVersionEntity>) => {
      const version = {
        id: `66666666-6666-4666-8666-66666666666${versions.length}`,
        tenantId: 'tenant-1',
        publishedAt: new Date('2026-12-02T00:00:00Z'),
        ...data,
      } as DocumentTemplateVersionEntity;

      versions.push(version);

      return version;
    }),
    findVersion: jest.fn(
      async (id: string, templateId?: string) =>
        versions.find((version) => version.id === id && (!templateId || version.templateId === templateId)) ?? null,
    ),
    listVersionsByIds: jest.fn(async (ids: string[]) => versions.filter((version) => ids.includes(version.id))),
    listVersions: jest.fn(async () => [...versions].reverse()),
    list: jest.fn(async () => ({ items: [...templates.values()], total: templates.size })),
  };
  const block = {
    id: BLOCK_ID,
    number: 'BLK-000007',
    currentVersionId: BLOCK_VERSION_ID,
  } as DocumentBuildingBlockEntity;
  const buildingBlocks = {
    listByIds: jest.fn(async () => [block]),
    listVersionsByIds: jest.fn(async () => [
      {
        ...blockVersion,
        content: { ...blockVersion.content, languages: options.blockLanguages ?? blockVersion.content.languages },
      },
    ]),
  };
  const numbers = { nextTemplateNumber: jest.fn(async () => ({ number: 'TPL-000012', numberScope: 's' })) };
  const render = {
    renderSpecimen: jest.fn(async () => ({ pdf: Buffer.from('%PDF-1.7 specimen'), pageCount: 2, fieldAreas: {} })),
  };
  let reservations = 0;
  const storedFiles = {
    reserve: jest.fn(async () => {
      reservations += 1;

      return { id: `res-${reservations}`, shas: { short: `sha${reservations}`, long: `long${reservations}` } };
    }),
    registerFromBuffer: jest.fn(async (input: { storageKey: string }) => ({ id: `row-${input.storageKey}` })),
  };
  const written = new Map<string, Buffer>();
  const fileStorage = {
    writeFile: jest.fn(async (_scope: string, key: string, content: Buffer) => {
      written.set(key, content);
    }),
    readFile: jest.fn(async (_scope: string, key: string) => written.get(key) ?? Buffer.alloc(0)),
  };
  const platformSeal = { sealOrThrow: jest.fn(async (pdf: Buffer) => Buffer.concat([pdf, Buffer.from(' sealed')])) };
  const auditLog = { log: jest.fn(async () => undefined) };
  const notifications = { publishDocumentTemplateVersionPublished: jest.fn() };
  const archives = new DocumentTemplateArchiveService(
    buildingBlocks as never,
    render as never,
    storedFiles as never,
    fileStorage as never,
    platformSeal as never,
  );
  const service = new DocumentTemplatesService(
    repository as never,
    numbers as never,
    archives,
    render as never,
    fileStorage as never,
    auditLog as never,
    notifications as never,
  );

  return {
    service,
    repository,
    render,
    storedFiles,
    fileStorage,
    platformSeal,
    auditLog,
    notifications,
    versions,
    written,
    templates,
  };
}

describe('DocumentTemplatesService', () => {
  it('creates drafts with a TPL number', async () => {
    const { service } = createService();
    const created = await service.create({ name: 'Agreement' });

    expect(created.number).toBe('TPL-000012');
    expect(created.definition).toEqual({ languages: ['en'], title: { en: 'Agreement' }, roles: [], blocks: [] });
    expect(created.currentVersion).toBe(0);
  });

  it('publishes a version: pins block versions, archives a sealed specimen + JSON per language', async () => {
    const { service, render, storedFiles, platformSeal, written, auditLog, notifications, fileStorage } =
      createService();

    await service.create({ name: 'Agreement', definition });

    const published = await service.publish(TEMPLATE_ID, 'admin-1');

    expect(published.version).toBe(1);
    expect(published.number).toBe('TPL-000012');
    expect(published.buildingBlockVersions).toEqual({ [BLOCK_ID]: BLOCK_VERSION_ID });
    expect(published.languages).toEqual(['en', 'de']);
    expect(published.artifacts.map((artifact) => artifact.language)).toEqual(['en', 'de']);

    const keys = templateArtifactKeys('tenant-1', 'TPL-000012', 1, 'de');

    expect(keys.pdf).toBe('tenant-1/TPL-000012/v1/TPL-000012-v1-de.pdf');
    expect(storedFiles.reserve).toHaveBeenCalledWith('tenant-1', FileStorageScope.documentTemplates, keys.pdf);
    expect(storedFiles.reserve).toHaveBeenCalledWith('tenant-1', FileStorageScope.documentTemplates, keys.json);
    expect(platformSeal.sealOrThrow).toHaveBeenCalledTimes(2);
    expect(fileStorage.writeFile).toHaveBeenCalledWith(
      FileStorageScope.documentTemplates,
      keys.pdf,
      expect.any(Buffer),
    );
    expect(written.get(keys.pdf)?.toString()).toBe('%PDF-1.7 specimen sealed');

    // The specimen prints the reserved Document ID and uses the pinned block markdown.
    const deCall = render.renderSpecimen.mock.calls.find((call) => (call as unknown[])[1] === 'de') as unknown as [
      TemplateDefinition,
      string,
      (block: unknown) => string | undefined,
      { documentIdShort: string; strictSources: boolean; specimenNotice: string },
    ];

    expect(deCall[3].strictSources).toBe(true);
    expect(deCall[3].specimenNotice).toContain('TPL-000012');
    expect(deCall[2](definition.blocks[1])).toBe('Begrenzt. [[initials:client:liab_ok]]');

    const json = JSON.parse(written.get(keys.json)?.toString() ?? '{}');

    expect(json).toMatchObject({
      kind: 'decabill.document_template_version',
      language: 'de',
      title: 'Dienstleistungsvertrag',
      template: { number: 'TPL-000012', version: 1 },
      buildingBlockVersions: { [BLOCK_ID]: BLOCK_VERSION_ID },
    });
    expect(json.definition.blocks[1]).toMatchObject({
      versionId: BLOCK_VERSION_ID,
      version: 3,
      markdown: 'Begrenzt. [[initials:client:liab_ok]]',
    });
    expect(json.definition.roles).toEqual([
      { key: 'client', label: 'Auftraggeber' },
      { key: 'contractor', label: 'Auftragnehmer' },
    ]);
    expect(json.documentId).toBe(published.artifacts[1].definitionDocumentId);

    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document_template.publish' }));
    expect(notifications.publishDocumentTemplateVersionPublished).toHaveBeenCalledWith({
      templateId: TEMPLATE_ID,
      number: 'TPL-000012',
      version: 1,
      versionId: published.id,
      languages: ['en', 'de'],
    });

    // No changes since: refused; after a change: v2.
    await expect(service.publish(TEMPLATE_ID)).rejects.toThrow('no unpublished changes');
    await service.update(TEMPLATE_ID, { definition: { ...definition, title: { en: 'Agreement 2', de: 'Vertrag 2' } } });
    await expect(service.publish(TEMPLATE_ID)).resolves.toMatchObject({ version: 2 });
  });

  it('refuses publishing when a building block lacks a template language', async () => {
    const { service, render } = createService({ blockLanguages: ['en'] });

    await service.create({ name: 'Agreement', definition });

    await expect(service.publish(TEMPLATE_ID)).rejects.toMatchObject({
      response: { errors: expect.arrayContaining(['block "liab": building block BLK-000007 has no de variant']) },
    });
    expect(render.renderSpecimen).not.toHaveBeenCalled();
  });

  it('refuses publishing invalid definitions (fields differ between languages)', async () => {
    const { service } = createService();

    await service.create({
      name: 'Agreement',
      definition: {
        ...definition,
        blocks: [
          {
            id: 'intro',
            type: DocumentBlockType.TEXT,
            markdown: { en: 'A [[text:client:ref]]', de: 'B' },
          },
        ],
      },
    });

    await expect(service.publish(TEMPLATE_ID)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('instantiates a version in German and English', async () => {
    const { service } = createService();

    await service.create({ name: 'Agreement', definition });

    const version = await service.publish(TEMPLATE_ID);
    const de = await service.instantiate(version.id, 'de');
    const en = await service.instantiate(version.id, 'en');

    expect(de.title).toBe('Dienstleistungsvertrag');
    expect(de.templateId).toBe(TEMPLATE_ID);
    expect(de.templateNumber).toBe('TPL-000012');
    expect(de.version).toBe(1);
    expect(de.definition.roles).toEqual([
      { key: 'client', label: 'Auftraggeber' },
      { key: 'contractor', label: 'Auftragnehmer' },
    ]);
    expect(de.definition.blocks[0]).toEqual({
      id: 'intro',
      type: DocumentBlockType.TEXT,
      markdown: 'Zwischen {{customer.company}} und {{issuer.name}}. Referenz [[text:client:ref?]]',
    });
    // Building blocks stay references (drafts follow the latest version).
    expect(de.definition.blocks[1]).toEqual({
      id: 'liab',
      type: DocumentBlockType.BUILDING_BLOCK,
      buildingBlockId: BLOCK_ID,
      roleMap: { a: 'client' },
    });
    expect(en.title).toBe('Service agreement');
    expect(en.definition.roles[0].label).toBe('Client');
  });

  it('refuses instantiating unknown languages and archived templates', async () => {
    const { service, templates } = createService();

    await service.create({ name: 'Agreement', definition: { ...definition, languages: ['en'] } });

    const version = await service.publish(TEMPLATE_ID);

    await expect(service.instantiate(version.id, 'de')).rejects.toThrow('not available in language de');

    (templates.get(TEMPLATE_ID) as DocumentTemplateEntity).archivedAt = new Date();
    await expect(service.instantiate(version.id, 'en')).rejects.toThrow('Archived');
  });

  it('serves the archived specimen and renders draft previews without archiving', async () => {
    const { service, storedFiles, render } = createService();

    await service.create({ name: 'Agreement', definition });

    const version = await service.publish(TEMPLATE_ID);
    const specimen = await service.specimen(TEMPLATE_ID, version.id, 'en');

    expect(specimen.fileName).toBe('TPL-000012-v1-en.pdf');
    expect(specimen.content.toString()).toBe('%PDF-1.7 specimen sealed');

    storedFiles.reserve.mockClear();

    const preview = await service.preview(TEMPLATE_ID, 'de');

    expect(preview.toString()).toBe('%PDF-1.7 specimen');
    expect(storedFiles.reserve).not.toHaveBeenCalled();
    expect(render.renderSpecimen).toHaveBeenLastCalledWith(
      definition,
      'de',
      expect.any(Function),
      expect.objectContaining({ number: 'TPL-000012' }),
    );
    await expect(service.preview(TEMPLATE_ID, 'xx' as never)).rejects.toThrow('no xx variant');
  });
});
