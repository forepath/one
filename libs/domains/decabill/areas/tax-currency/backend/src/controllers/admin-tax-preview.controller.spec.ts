import { REQUIRE_SCOPES_KEY, UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { AdminTaxPreviewController } from './admin-tax-preview.controller';

describe('AdminTaxPreviewController', () => {
  const previews = { preview: jest.fn() };
  const controller = new AdminTaxPreviewController(previews as never);

  it('is for administrators and managers', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminTaxPreviewController)).toEqual([UserRole.ADMIN, UserRole.MANAGER]);
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, AdminTaxPreviewController)).toEqual(['billing:admin']);
  });

  it('previews the VAT of the customer in the request', async () => {
    const request = { userId: 'u1', lineItems: [] };

    previews.preview.mockResolvedValue({ taxMode: 'eu_reverse_charge' });

    await expect(controller.previewTax(request)).resolves.toEqual({ taxMode: 'eu_reverse_charge' });
    expect(previews.preview).toHaveBeenCalledWith(request);
  });
});
