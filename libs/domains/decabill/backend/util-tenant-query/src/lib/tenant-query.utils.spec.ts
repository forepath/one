import {
  runWithTenantId,
  SHARED_NUMBER_SCOPE,
  TENANTS_SHARED_NUMBERS_ENV,
} from '@forepath/shared/backend/util-http-context';

import {
  applyProjectTenantFilter,
  applyServiceTypeTenantFilter,
  applyUserTenantFilter,
  getRequiredTenantId,
  resolveNumberScopeKey,
} from './tenant-query.utils';

describe('tenant-query.utils', () => {
  it('getRequiredTenantId defaults to default outside async context', () => {
    expect(getRequiredTenantId()).toBe('default');
  });

  it('getRequiredTenantId reads bound tenant id', () => {
    runWithTenantId('tenant-x', () => {
      expect(getRequiredTenantId()).toBe('tenant-x');
    });
  });

  it('applyUserTenantFilter adds tenant predicate', () => {
    const qb = { andWhere: jest.fn().mockReturnThis() };

    runWithTenantId('tenant-y', () => {
      applyUserTenantFilter(qb as never, 'u');
    });

    expect(qb.andWhere).toHaveBeenCalledWith('u.tenant_id = :tenantId', { tenantId: 'tenant-y' });
  });

  it('applyServiceTypeTenantFilter adds tenant predicate', () => {
    const qb = { andWhere: jest.fn().mockReturnThis() };

    runWithTenantId('tenant-z', () => {
      applyServiceTypeTenantFilter(qb as never, 'st');
    });

    expect(qb.andWhere).toHaveBeenCalledWith('st.tenant_id = :tenantId', { tenantId: 'tenant-z' });
  });

  it('applyProjectTenantFilter joins user and adds tenant predicate', () => {
    const qb = { innerJoin: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis() };

    runWithTenantId('tenant-p', () => {
      applyProjectTenantFilter(qb as never, 'project', 'user');
    });

    expect(qb.innerJoin).toHaveBeenCalledWith('users', 'user', 'user.id = project.user_id');
    expect(qb.andWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'tenant-p' });
  });

  describe('resolveNumberScopeKey', () => {
    const original = process.env[TENANTS_SHARED_NUMBERS_ENV];

    afterEach(() => {
      if (original === undefined) {
        delete process.env[TENANTS_SHARED_NUMBERS_ENV];
      } else {
        process.env[TENANTS_SHARED_NUMBERS_ENV] = original;
      }
    });

    it('returns shared scope by default', () => {
      delete process.env[TENANTS_SHARED_NUMBERS_ENV];

      expect(resolveNumberScopeKey()).toBe(SHARED_NUMBER_SCOPE);
    });

    it('returns current tenant when TENANTS_SHARED_NUMBERS is false', () => {
      process.env[TENANTS_SHARED_NUMBERS_ENV] = 'false';

      runWithTenantId('acme', () => expect(resolveNumberScopeKey()).toBe('acme'));
    });
  });
});
