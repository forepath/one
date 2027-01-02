import { REQUIRE_SCOPES_KEY } from '@forepath/shared/backend/util-access';
import { BadRequestException } from '@nestjs/common';

import { TaxPreviewController } from './tax-preview.controller';

describe('TaxPreviewController', () => {
  const previews = { preview: jest.fn() };
  const controller = new TaxPreviewController(previews as never);
  const lineItems = [{ quantity: 1, unitPriceNet: 100 }];

  beforeEach(() => previews.preview.mockReset());

  it('belongs to the catalog', () => {
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, TaxPreviewController)).toEqual(['catalog:read']);
  });

  it('always counts for the signed-in customer, whoever the request names', async () => {
    previews.preview.mockResolvedValue({ taxMode: 'domestic_vat' });

    await expect(
      controller.taxPreview({ userId: 'someone-else', lineItems }, { user: { id: 'u1' } } as never),
    ).resolves.toEqual({ taxMode: 'domestic_vat' });
    expect(previews.preview).toHaveBeenCalledWith({ userId: 'u1', lineItems });
  });

  it('refuses without a user', async () => {
    await expect(controller.taxPreview({ lineItems })).rejects.toThrow(BadRequestException);
    expect(previews.preview).not.toHaveBeenCalled();
  });
});
