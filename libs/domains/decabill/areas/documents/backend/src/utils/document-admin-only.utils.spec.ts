import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

import { assertCanPublish } from './document-admin-only.utils';

describe('assertCanPublish', () => {
  it('only lets administrators and the static credential publish', () => {
    expect(() => assertCanPublish({ isApiKeyAuth: false, userRole: UserRole.ADMIN } as never)).not.toThrow();
    expect(() => assertCanPublish({ isApiKeyAuth: true } as never)).not.toThrow();
    expect(() => assertCanPublish({ isApiKeyAuth: false, userRole: UserRole.MANAGER } as never)).toThrow(
      ForbiddenException,
    );
  });
});
