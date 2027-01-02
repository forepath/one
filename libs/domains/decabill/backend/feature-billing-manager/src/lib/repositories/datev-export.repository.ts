import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { filterBySearchText, loadBySearchIds, SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { DatevExportScope, DatevExportStatus } from '../constants/datev-export.constants';
import { DatevExportEntity } from '../entities/datev-export.entity';
import { DATEV_EXPORTS_SEARCH } from '../search/datev/datev-search.constants';

export interface DatevExportListParams {
  scope: DatevExportScope;
  tenantId?: string;
  year?: number;
  limit: number;
  offset: number;
  search?: string;
}

@Injectable()
export class DatevExportRepository {
  constructor(
    @InjectRepository(DatevExportEntity)
    private readonly repository: Repository<DatevExportEntity>,
    @Optional() @Inject(SEARCH_INDEX) private readonly searchIndex?: SearchIndexApi,
  ) {}

  async findById(id: string): Promise<DatevExportEntity | null> {
    return await this.repository.findOne({ where: { id } });
  }

  async findByPeriod(
    scope: DatevExportScope,
    tenantId: string,
    year: number,
    month: number,
  ): Promise<DatevExportEntity | null> {
    return await this.repository.findOne({
      where: {
        scope,
        tenantId,
        periodYear: year,
        periodMonth: month,
      },
    });
  }

  async findAllForAdmin(params: DatevExportListParams): Promise<{ items: DatevExportEntity[]; total: number }> {
    const search = params.search?.trim();

    if (search && this.searchIndex) {
      const lookup = await this.searchIndex.searchIds('datev-exports', search, {
        tenantId: getRequiredTenantId(),
        limit: params.limit,
        offset: params.offset,
      });
      const hydrated = await loadBySearchIds(lookup, (ids) => this.repository.findBy({ id: In(ids) }));

      if (hydrated) {
        return hydrated;
      }
    }

    const qb = this.repository.createQueryBuilder('export').where('export.scope = :scope', { scope: params.scope });

    if (params.scope === DatevExportScope.TENANT && params.tenantId) {
      qb.andWhere('export.tenant_id = :tenantId', { tenantId: params.tenantId });
    }

    if (params.year != null) {
      qb.andWhere('export.period_year = :year', { year: params.year });
    }

    if (search) {
      filterBySearchText(qb, DATEV_EXPORTS_SEARCH, 'export', search);
    }

    const total = await qb.getCount();
    const items = await qb
      .orderBy('export.period_year', 'DESC')
      .addOrderBy('export.period_month', 'DESC')
      .addOrderBy('export.created_at', 'DESC')
      .take(params.limit)
      .skip(params.offset)
      .getMany();

    return { items, total };
  }

  async create(data: Partial<DatevExportEntity>): Promise<DatevExportEntity> {
    const entity = this.repository.create(data);

    return await this.repository.save(entity);
  }

  async update(id: string, data: Partial<DatevExportEntity>): Promise<DatevExportEntity | null> {
    await this.repository.update(id, data);

    return await this.findById(id);
  }
}

export { DatevExportScope, DatevExportStatus };
