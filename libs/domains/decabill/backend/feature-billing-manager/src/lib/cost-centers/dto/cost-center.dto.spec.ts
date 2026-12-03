import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { CostCenterBookingsQueryDto, CostCenterFieldsDto, CostCenterRangeQueryDto } from './cost-center.dto';

const errors = <T extends object>(cls: new () => T, plain: object) =>
  validateSync(plainToInstance(cls, plain) as object, { whitelist: true, forbidNonWhitelisted: true }).map(
    (e) => e.property,
  );

describe('cost center DTOs', () => {
  it('rejects impossible dates before they reach Postgres', () => {
    expect(errors(CostCenterRangeQueryDto, { from: '2026-02-29', to: '2026-12-31' })).toEqual(['from']);
    expect(errors(CostCenterRangeQueryDto, { from: '2026-13-01', to: '2026-01-45' })).toEqual(['from', 'to']);
    expect(errors(CostCenterRangeQueryDto, { from: '2028-02-29', to: '2028-12-31' })).toEqual([]);
  });

  it('accepts uuid or unassigned as cost center filter only', () => {
    expect(errors(CostCenterBookingsQueryDto, { costCenterId: 'unassigned' })).toEqual([]);
    expect(errors(CostCenterBookingsQueryDto, { costCenterId: "1' OR '1'='1" })).toEqual(['costCenterId']);
    expect(errors(CostCenterBookingsQueryDto, { limit: 5000 })).toEqual(['limit']);
  });

  it('validates numbers and forbids unknown fields', () => {
    expect(errors(CostCenterFieldsDto, { number: '100.A-1_x', name: 'Sales' })).toEqual([]);
    expect(errors(CostCenterFieldsDto, { number: '-100', name: 'Sales' })).toEqual(['number']);
    expect(errors(CostCenterFieldsDto, { number: '100', name: 'Sales', tenantId: 'other' })).toEqual(['tenantId']);
  });
});
