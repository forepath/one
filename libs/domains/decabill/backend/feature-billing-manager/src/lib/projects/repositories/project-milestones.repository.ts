import { applyProjectTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { filterBySearchText, loadBySearchIds, SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { MILESTONES_SEARCH } from '../../search/projects/projects-search.constants';
import { ProjectMilestoneEntity } from '../entities/project-milestone.entity';

@Injectable()
export class ProjectMilestonesRepository {
  constructor(
    @InjectRepository(ProjectMilestoneEntity)
    private readonly repository: Repository<ProjectMilestoneEntity>,
    @Optional() @Inject(SEARCH_INDEX) private readonly searchIndex?: SearchIndexApi,
  ) {}

  private baseQuery(alias = 'milestone') {
    return this.repository
      .createQueryBuilder(alias)
      .innerJoin('billing_projects', 'project', `project.id = ${alias}.project_id`);
  }

  async findByIdOrThrow(id: string): Promise<ProjectMilestoneEntity> {
    const qb = this.baseQuery('milestone').where('milestone.id = :id', { id });

    applyProjectTenantFilter(qb, 'project');

    const entity = await qb.getOne();

    if (!entity) {
      throw new NotFoundException(`Project milestone with ID ${id} not found`);
    }

    return entity;
  }

  async findAllByProject(projectId: string, search?: string): Promise<ProjectMilestoneEntity[]> {
    const trimmedSearch = search?.trim();

    if (trimmedSearch && this.searchIndex) {
      const lookup = await this.searchIndex.searchIds('milestones', trimmedSearch, {
        tenantId: getRequiredTenantId(),
        extraFilters: { projectId },
      });
      const hydrated = await loadBySearchIds(lookup, (ids) => this.repository.findBy({ id: In(ids) }));

      if (hydrated) {
        return hydrated.items;
      }
    }

    const qb = this.baseQuery('milestone')
      .where('milestone.project_id = :projectId', { projectId })
      .orderBy('milestone.sortOrder', 'ASC')
      .addOrderBy('milestone.createdAt', 'ASC');

    applyProjectTenantFilter(qb, 'project');

    if (trimmedSearch) {
      filterBySearchText(qb, MILESTONES_SEARCH, 'milestone', trimmedSearch);
    }

    return await qb.getMany();
  }

  async create(dto: Partial<ProjectMilestoneEntity>): Promise<ProjectMilestoneEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<ProjectMilestoneEntity>): Promise<ProjectMilestoneEntity> {
    const entity = await this.findByIdOrThrow(id);

    Object.assign(entity, dto);

    return await this.repository.save(entity);
  }

  async delete(id: string): Promise<void> {
    await this.findByIdOrThrow(id);
    await this.repository.delete(id);
  }
}
