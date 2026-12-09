import { NotFoundException, UnsupportedMediaTypeException } from '@nestjs/common';

import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServicePlanImageEntity } from '../entities/service-plan-image.entity';

import { ServicePlanImagesService } from './service-plan-images.service';

const PLAN_A = '11111111-1111-4111-8111-111111111111';
const PLAN_B = '22222222-2222-4222-8222-222222222222';
const ARTICLE_1 = '33333333-3333-4333-8333-333333333333';
const ARTICLE_2 = '44444444-4444-4444-8444-444444444444';

function imageRow(overrides: Partial<ServicePlanImageEntity>): ServicePlanImageEntity {
  return {
    id: 'img',
    tenantId: 'default',
    planId: PLAN_A,
    storedFileId: null,
    storageKey: 'default/plans/a/img.png',
    fileName: 'img.png',
    contentType: 'image/png',
    byteSize: '10',
    altText: null,
    position: 0,
    createdByUserId: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

function plan(overrides: Partial<ServicePlanEntity>): ServicePlanEntity {
  return { id: PLAN_A, isActive: true, inventoryArticles: null, name: 'Plan', ...overrides } as ServicePlanEntity;
}

describe('ServicePlanImagesService', () => {
  let planRows: ServicePlanImageEntity[];
  let repository: { find: jest.Mock; findOne: jest.Mock; count: jest.Mock; save: jest.Mock };
  let plansRepository: { findById: jest.Mock; findByIdOrThrow: jest.Mock };
  let articleImages: { rowsFor: jest.Mock };
  let fileStorage: { writeFile: jest.Mock; readFile: jest.Mock };
  let service: ServicePlanImagesService;
  /** Without a tenant context the default tenant applies. */
  const run = <T>(fn: () => Promise<T>): Promise<T> => fn();

  beforeEach(() => {
    planRows = [];
    repository = {
      find: jest.fn(async ({ where }) =>
        planRows.filter((row) => (where.planId.value as string[]).includes(row.planId)),
      ),
      findOne: jest.fn(
        async ({ where }) =>
          planRows.find(
            (row) => row.id === where.id && row.planId === where.planId && row.tenantId === where.tenantId,
          ) ?? null,
      ),
      count: jest.fn(async () => 0),
      save: jest.fn(async (row) => ({ ...row, createdAt: new Date('2026-12-01T00:00:00Z') })),
    };
    plansRepository = {
      findById: jest.fn(async (id: string) =>
        id === PLAN_A ? plan({}) : id === PLAN_B ? plan({ id: PLAN_B, isActive: false }) : null,
      ),
      findByIdOrThrow: jest.fn(async () => plan({})),
    };
    articleImages = { rowsFor: jest.fn(async () => []) };
    fileStorage = { writeFile: jest.fn(), readFile: jest.fn(async () => Buffer.from('png')) };
    service = new ServicePlanImagesService(
      { getRepository: () => repository } as never,
      plansRepository as never,
      articleImages as never,
      fileStorage as never,
      { registerFromBuffer: jest.fn(async () => ({ id: 'stored-1' })) } as never,
      { log: jest.fn() } as never,
    );
  });

  describe('refsFor', () => {
    it('prefers the own plan pictures', async () => {
      planRows = [imageRow({ id: 'own-1', altText: 'Cover' })];

      const refs = await run(() =>
        service.refsFor([plan({ inventoryArticles: [{ articleId: ARTICLE_1, quantity: 1 }] })]),
      );

      expect(refs.get(PLAN_A)).toEqual([{ id: 'own-1', altText: 'Cover', contentType: 'image/png' }]);
      expect(articleImages.rowsFor).toHaveBeenCalledWith([]);
    });

    it('falls back to the pictures of the first included article that has some', async () => {
      articleImages.rowsFor.mockResolvedValue([
        { id: 'art-2a', articleId: ARTICLE_2, altText: null, contentType: 'image/webp' },
      ]);

      const refs = await run(() =>
        service.refsFor([
          plan({
            inventoryArticles: [
              { articleId: ARTICLE_1, quantity: 1 },
              { articleId: ARTICLE_2, quantity: 1 },
            ],
          }),
        ]),
      );

      expect(refs.get(PLAN_A)).toEqual([
        { id: 'art-2a', altText: null, contentType: 'image/webp', articleId: ARTICLE_2 },
      ]);
    });

    it('gives plans without any picture an empty list', async () => {
      const refs = await run(() => service.refsFor([plan({})]));

      expect(refs.get(PLAN_A)).toEqual([]);
    });
  });

  describe('read', () => {
    it('serves a picture of the plan', async () => {
      planRows = [imageRow({ id: 'img-1' })];

      const result = await run(() => service.read(PLAN_A, 'img-1', { activeOnly: true }));

      expect(result.buffer.toString()).toBe('png');
    });

    it('hides pictures of deactivated plans from customers', async () => {
      planRows = [imageRow({ id: 'img-b', planId: PLAN_B })];

      await expect(run(() => service.read(PLAN_B, 'img-b', { activeOnly: true }))).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(run(() => service.read(PLAN_B, 'img-b', { activeOnly: false }))).resolves.toBeDefined();
    });

    it('never serves a picture through another plan', async () => {
      planRows = [imageRow({ id: 'img-b', planId: PLAN_B })];

      await expect(run(() => service.read(PLAN_A, 'img-b', { activeOnly: false }))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('never serves stored files that are not pictures', async () => {
      planRows = [imageRow({ id: 'img-1', contentType: 'text/html' })];

      await expect(run(() => service.read(PLAN_A, 'img-1', { activeOnly: false }))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('upload', () => {
    it('rejects content that is not a picture, whatever the client claims', async () => {
      const file = { buffer: Buffer.from('<html><script>alert(1)</script></html>'), originalname: 'x.png' };

      await expect(run(() => service.upload(PLAN_A, file as never, null))).rejects.toBeInstanceOf(
        UnsupportedMediaTypeException,
      );
      expect(fileStorage.writeFile).not.toHaveBeenCalled();
    });

    it('stores a PNG under the tenant and plan', async () => {
      const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
      const result = await run(() =>
        service.upload(PLAN_A, { buffer: png, originalname: '../../evil.png' } as never, '  Cover '),
      );

      expect(result.contentType).toBe('image/png');
      expect(result.altText).toBe('Cover');
      expect(fileStorage.writeFile.mock.calls[0][1]).toMatch(new RegExp(`^default/plans/${PLAN_A}/[0-9a-f-]+-[^/]+$`));
    });
  });
});
