import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CreateExternalImportConfigDto } from '../dto/context-import/create-external-import-config.dto';
import { ExternalImportConfigResponseDto } from '../dto/context-import/external-import-config-response.dto';
import { UpdateExternalImportConfigDto } from '../dto/context-import/update-external-import-config.dto';
import { ExternalImportConfigEntity } from '../entities/external-import-config.entity';
import { ExternalImportKind, ExternalImportProviderId } from '../entities/external-import.enums';
import { TicketStatus } from '../entities/ticket.enums';
import type { ImportConfigEventType } from '../notifications/context-import/context-import-events.types';
import { toImportConfigEvent } from '../notifications/context-import/context-import-events.utils';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import {
  applyAgenstraSearchIlike,
  hydrateEntitiesBySearchIds,
  sanitizeListSearch,
  tryAgenstraSearchIds,
} from '../search/agenstra-search-list.util';

@Injectable()
export class ExternalImportConfigService {
  private readonly logger = new Logger(ExternalImportConfigService.name);

  constructor(
    @InjectRepository(ExternalImportConfigEntity)
    private readonly repo: Repository<ExternalImportConfigEntity>,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly searchIndex: AgenstraSearchIndexService,
    @Optional()
    @Inject(AGENSTRA_EVENTS)
    private readonly notificationPublisher?: AgenstraEventsApi<ImportConfigEventType>,
  ) {}

  private map(row: ExternalImportConfigEntity): ExternalImportConfigResponseDto {
    return {
      id: row.id,
      provider: row.provider,
      importKind: row.importKind,
      atlassianConnectionId: row.atlassianConnectionId,
      clientId: row.clientId,
      enabled: row.enabled,
      jiraBoardId: row.jiraBoardId ?? null,
      jql: row.jql ?? null,
      importTargetTicketStatus: row.importTargetTicketStatus ?? TicketStatus.DRAFT,
      confluenceSpaceKey: row.confluenceSpaceKey ?? null,
      confluenceRootPageId: row.confluenceRootPageId ?? null,
      cql: row.cql ?? null,
      agenstraParentTicketId: row.agenstraParentTicketId ?? null,
      agenstraParentFolderId: row.agenstraParentFolderId ?? null,
      lastRunAt: row.lastRunAt ?? null,
      lastError: row.lastError ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private assertAnchors(dto: {
    importKind: ExternalImportKind;
    agenstraParentTicketId?: string | null;
    agenstraParentFolderId?: string | null;
  }): void {
    if (dto.importKind === ExternalImportKind.JIRA && dto.agenstraParentFolderId) {
      throw new BadRequestException('Jira import cannot set agenstraParentFolderId');
    }

    if (dto.importKind === ExternalImportKind.CONFLUENCE && dto.agenstraParentTicketId) {
      throw new BadRequestException('Confluence import cannot set agenstraParentTicketId');
    }
  }

  private assertJqlForJira(jql: string | null | undefined): void {
    if (!jql?.trim()) {
      throw new BadRequestException('JQL is required for Jira import configs');
    }
  }

  private assertCqlForConfluence(cql: string | null | undefined): void {
    if (!cql?.trim()) {
      throw new BadRequestException('CQL is required for Confluence import configs');
    }
  }

  async findAll(limit = 10, offset = 0, search?: string): Promise<ExternalImportConfigResponseDto[]> {
    const sanitized = sanitizeListSearch(search);
    let rows: ExternalImportConfigEntity[];

    if (sanitized) {
      const clientIds = await this.clientsRepository.listIds();
      const openSearchIds = await tryAgenstraSearchIds(
        this.searchIndex,
        {
          entityType: 'import-configs',
          query: sanitized,
          clientIds,
          limit,
          offset,
        },
        this.logger,
      );
      const hydrated = await hydrateEntitiesBySearchIds(this.repo, openSearchIds);

      if (hydrated) {
        rows = hydrated.items;
      } else {
        const qb = this.repo.createQueryBuilder('c').orderBy('c.created_at', 'DESC');

        applyAgenstraSearchIlike(qb, 'import-configs', 'c', sanitized);
        qb.take(limit).skip(offset);
        rows = await qb.getMany();
      }
    } else {
      rows = await this.repo.find({
        order: { createdAt: 'DESC' },
        take: limit,
        skip: offset,
      });
    }

    return rows.map((r) => this.map(r));
  }

  async findOne(id: string): Promise<ExternalImportConfigResponseDto> {
    const row = await this.repo.findOne({ where: { id } });

    if (!row) {
      throw new NotFoundException('Import config not found');
    }

    return this.map(row);
  }

  async findEntityWithConnection(id: string): Promise<ExternalImportConfigEntity | null> {
    return await this.repo.findOne({
      where: { id },
      relations: { atlassianConnection: true },
    });
  }

  async findEnabledForSchedulerBatch(limit: number): Promise<ExternalImportConfigEntity[]> {
    return await this.repo.find({
      where: { enabled: true, provider: ExternalImportProviderId.ATLASSIAN },
      order: { lastRunAt: 'ASC', id: 'ASC' },
      take: limit,
      relations: { atlassianConnection: true },
    });
  }

  async create(dto: CreateExternalImportConfigDto): Promise<ExternalImportConfigResponseDto> {
    if (dto.provider !== ExternalImportProviderId.ATLASSIAN) {
      throw new BadRequestException('Only atlassian provider is supported');
    }

    this.assertAnchors(dto);

    if (dto.importKind === ExternalImportKind.JIRA) {
      this.assertJqlForJira(dto.jql);
    }

    if (dto.importKind === ExternalImportKind.CONFLUENCE) {
      this.assertCqlForConfluence(dto.cql);
    }

    const importTargetTicketStatus =
      dto.importKind === ExternalImportKind.JIRA
        ? (dto.importTargetTicketStatus ?? TicketStatus.DRAFT)
        : TicketStatus.DRAFT;
    const saved = await this.repo.save(
      this.repo.create({
        provider: dto.provider,
        importKind: dto.importKind,
        atlassianConnectionId: dto.atlassianConnectionId,
        clientId: dto.clientId,
        enabled: dto.enabled ?? true,
        jiraBoardId: dto.jiraBoardId ?? null,
        jql: dto.jql ?? null,
        importTargetTicketStatus,
        confluenceSpaceKey: dto.confluenceSpaceKey ?? null,
        confluenceRootPageId: dto.confluenceRootPageId ?? null,
        cql: dto.cql ?? null,
        agenstraParentTicketId: dto.agenstraParentTicketId ?? null,
        agenstraParentFolderId: dto.agenstraParentFolderId ?? null,
      }),
    );

    this.notificationPublisher?.publish('import_config.created', toImportConfigEvent(saved));

    return this.map(saved);
  }

  async update(id: string, dto: UpdateExternalImportConfigDto): Promise<ExternalImportConfigResponseDto> {
    const row = await this.repo.findOne({ where: { id } });

    if (!row) {
      throw new NotFoundException('Import config not found');
    }

    const nextTicket =
      dto.agenstraParentTicketId !== undefined ? dto.agenstraParentTicketId : row.agenstraParentTicketId;
    const nextFolder =
      dto.agenstraParentFolderId !== undefined ? dto.agenstraParentFolderId : row.agenstraParentFolderId;

    this.assertAnchors({
      importKind: row.importKind,
      agenstraParentTicketId: nextTicket,
      agenstraParentFolderId: nextFolder,
    });

    if (dto.atlassianConnectionId !== undefined) {
      row.atlassianConnectionId = dto.atlassianConnectionId;
    }

    if (dto.clientId !== undefined) {
      row.clientId = dto.clientId;
    }

    if (dto.enabled !== undefined) {
      row.enabled = dto.enabled;
    }

    if (dto.jiraBoardId !== undefined) {
      row.jiraBoardId = dto.jiraBoardId;
    }

    if (dto.jql !== undefined) {
      row.jql = dto.jql;
    }

    if (dto.confluenceSpaceKey !== undefined) {
      row.confluenceSpaceKey = dto.confluenceSpaceKey;
    }

    if (dto.confluenceRootPageId !== undefined) {
      row.confluenceRootPageId = dto.confluenceRootPageId;
    }

    if (dto.cql !== undefined) {
      row.cql = dto.cql;
    }

    if (dto.agenstraParentTicketId !== undefined) {
      row.agenstraParentTicketId = dto.agenstraParentTicketId;
    }

    if (dto.agenstraParentFolderId !== undefined) {
      row.agenstraParentFolderId = dto.agenstraParentFolderId;
    }

    if (dto.importTargetTicketStatus !== undefined && row.importKind === ExternalImportKind.JIRA) {
      row.importTargetTicketStatus = dto.importTargetTicketStatus ?? TicketStatus.DRAFT;
    }

    if (row.importKind === ExternalImportKind.JIRA) {
      this.assertJqlForJira(row.jql);
    }

    if (row.importKind === ExternalImportKind.CONFLUENCE) {
      this.assertCqlForConfluence(row.cql);
    }

    const saved = await this.repo.save(row);

    this.notificationPublisher?.publish('import_config.updated', toImportConfigEvent(saved));

    return this.map(saved);
  }

  async recordRunOutcome(id: string, errorMessage: string | null | undefined): Promise<void> {
    const normalized = errorMessage == null || String(errorMessage).trim() === '' ? null : String(errorMessage).trim();
    const row = await this.repo.findOne({ where: { id } });

    if (!row) {
      return;
    }

    row.lastRunAt = new Date();
    row.lastError = normalized;
    await this.repo.save(row);
    this.notificationPublisher?.publish(
      normalized ? 'import_config.run_failed' : 'import_config.run_completed',
      toImportConfigEvent(row),
    );
  }

  async delete(id: string): Promise<void> {
    const existing = await this.repo.findOne({ where: { id } });
    const res = await this.repo.delete(id);

    if (!res.affected) {
      throw new NotFoundException('Import config not found');
    }

    if (existing) {
      this.notificationPublisher?.publish('import_config.deleted', toImportConfigEvent(existing));
    }
  }
}
