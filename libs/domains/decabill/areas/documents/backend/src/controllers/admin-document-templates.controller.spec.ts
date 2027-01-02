import { UserRole } from '@forepath/shared/backend/util-access';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateDocumentBuildingBlockDto, UpdateDocumentBuildingBlockDto } from '../dto/document-building-block.dto';
import { CreateDocumentTemplateDto, PreviewDocumentTemplateDto } from '../dto/document-template.dto';

import { AdminDocumentBuildingBlocksController } from './admin-document-building-blocks.controller';
import { AdminDocumentTemplatesController } from './admin-document-templates.controller';

const ID = '77777777-7777-4777-8777-777777777777';
const VERSION_ID = '88888888-8888-4888-8888-888888888888';

function request(role?: UserRole, apiKey = false) {
  return apiKey ? { apiKeyAuthenticated: true } : { user: { id: 'u1', roles: role ? [role] : [] } };
}

describe('AdminDocumentTemplatesController', () => {
  const service = {
    publish: jest.fn(async () => ({ id: VERSION_ID })),
    preview: jest.fn(async () => Buffer.from('%PDF')),
    specimen: jest.fn(async () => ({ content: Buffer.from('%PDF'), fileName: 'TPL-000001-v1-en.pdf' })),
    list: jest.fn(async () => ({ items: [], total: 0, limit: 20, offset: 0 })),
  };
  const controller = new AdminDocumentTemplatesController(service as never);

  beforeEach(() => jest.clearAllMocks());

  it('lets only admins publish (managers manage drafts)', async () => {
    await expect(controller.publish(ID, request(UserRole.MANAGER) as never)).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.publish).not.toHaveBeenCalled();

    await controller.publish(ID, request(UserRole.ADMIN) as never);
    expect(service.publish).toHaveBeenCalledWith(ID, 'u1');

    await controller.publish(ID, request(undefined, true) as never);
    expect(service.publish).toHaveBeenCalledTimes(2);
  });

  it('validates the language of specimen downloads and previews', async () => {
    await expect(controller.specimen(ID, VERSION_ID, 'fr')).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.specimen(ID, VERSION_ID, undefined)).rejects.toBeInstanceOf(BadRequestException);

    const file = await controller.specimen(ID, VERSION_ID, 'en');

    expect(file.getHeaders()).toMatchObject({ type: 'application/pdf' });
    expect(service.specimen).toHaveBeenCalledWith(ID, VERSION_ID, 'en');

    await controller.preview(ID, { language: 'de' });
    expect(service.preview).toHaveBeenCalledWith(ID, 'de');
  });

  it('declares admin + manager roles and the documents:admin scope', () => {
    const roles =
      Reflect.getMetadata('usersRoles', AdminDocumentTemplatesController) ??
      Reflect.getMetadataKeys(AdminDocumentTemplatesController)
        .map((key) => Reflect.getMetadata(key, AdminDocumentTemplatesController))
        .find((value) => Array.isArray(value) && value.includes(UserRole.MANAGER));

    expect(roles).toEqual(expect.arrayContaining([UserRole.ADMIN, UserRole.MANAGER]));

    const scopes = Reflect.getMetadataKeys(AdminDocumentTemplatesController.prototype.publish)
      .map((key) => Reflect.getMetadata(key, AdminDocumentTemplatesController.prototype.publish))
      .find((value) => Array.isArray(value) && value.includes('documents:admin'));

    expect(scopes).toEqual(['documents:admin']);
  });
});

describe('AdminDocumentBuildingBlocksController', () => {
  it('lets only admins publish', async () => {
    const service = { publish: jest.fn(async () => ({ id: VERSION_ID })) };
    const controller = new AdminDocumentBuildingBlocksController(service as never);

    await expect(controller.publish(ID, request(UserRole.MANAGER) as never)).rejects.toBeInstanceOf(ForbiddenException);
    await controller.publish(ID, request(UserRole.ADMIN) as never);
    expect(service.publish).toHaveBeenCalledWith(ID, 'u1');
  });
});

describe('document template / building block DTOs', () => {
  it('require a name and limit lengths', async () => {
    expect(await validate(plainToInstance(CreateDocumentTemplateDto, { name: '  ' }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(CreateDocumentTemplateDto, { name: 'x'.repeat(201) }))).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(CreateDocumentTemplateDto, { name: 'Agreement', definition: [] })),
    ).not.toHaveLength(0);
    expect(await validate(plainToInstance(CreateDocumentTemplateDto, { name: 'Agreement' }))).toHaveLength(0);
    expect(
      await validate(plainToInstance(CreateDocumentBuildingBlockDto, { name: 'Block', locked: 'yes' })),
    ).not.toHaveLength(0);
    expect(await validate(plainToInstance(UpdateDocumentBuildingBlockDto, { category: null }))).toHaveLength(0);
  });

  it('accept only output languages for previews', async () => {
    expect(await validate(plainToInstance(PreviewDocumentTemplateDto, { language: 'de' }))).toHaveLength(0);
    expect(await validate(plainToInstance(PreviewDocumentTemplateDto, { language: 'fr' }))).not.toHaveLength(0);
  });
});
