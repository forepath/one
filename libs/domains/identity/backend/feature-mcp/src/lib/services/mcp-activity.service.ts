import {
  McpActivityEntity,
  type McpActivityOutcome,
  UserEntity,
  UserPersonalAccessTokenEntity,
} from '@forepath/identity/backend';
import { getQueueRole, shouldRunApiHttp } from '@forepath/shared/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import type { McpAccess, McpOperation } from '../catalog/mcp-catalog.types';
import { MCP_ACTIVITY_CLEANUP_INTERVAL_MS, MCP_ACTIVITY_RETENTION_DAYS } from '../constants/mcp.constants';
import type { ListMcpActivityQueryDto, McpActivityListDto } from '../dto/mcp-settings.dto';
import type { McpPrincipal } from '../mcp-module.options';

/** Records who ran which operation with which token (never the arguments or results) and removes old entries. */
@Injectable()
export class McpActivityService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(McpActivityService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    @InjectRepository(McpActivityEntity) private readonly repository: Repository<McpActivityEntity>,
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(UserPersonalAccessTokenEntity)
    private readonly tokens: Repository<UserPersonalAccessTokenEntity>,
  ) {}

  onApplicationBootstrap(): void {
    if (!shouldRunApiHttp(getQueueRole())) {
      return;
    }

    void this.removeExpired();
    this.timer = setInterval(() => void this.removeExpired(), MCP_ACTIVITY_CLEANUP_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Never fails the call it records. */
  async record(
    principal: McpPrincipal,
    operation: McpOperation,
    result: { access: McpAccess; outcome: McpActivityOutcome; statusCode: number | null; durationMs: number },
  ): Promise<void> {
    try {
      await this.repository.insert({
        tenantId: principal.tenantId,
        userId: principal.userId,
        tokenId: principal.tokenId,
        operation: operation.id.slice(0, 200),
        area: operation.area.slice(0, 100),
        ...result,
      });
    } catch (error) {
      this.logger.warn(`Could not record MCP activity: ${(error as Error).message}`);
    }
  }

  async list(query: ListMcpActivityQueryDto): Promise<McpActivityListDto> {
    const builder = this.repository
      .createQueryBuilder('activity')
      .where('activity.tenantId = :tenantId', { tenantId: getTenantIdOrDefault() });

    if (query.userId) {
      builder.andWhere('activity.userId = :userId', { userId: query.userId });
    }

    if (query.outcome) {
      builder.andWhere('activity.outcome = :outcome', { outcome: query.outcome });
    }

    if (query.search?.trim()) {
      const term = `%${query.search.trim().replace(/[\\%_]/g, '\\$&')}%`;

      builder.andWhere('(activity.operation ILIKE :term OR activity.area ILIKE :term)', { term });
    }

    const [rows, total] = await builder
      .orderBy('activity.createdAt', 'DESC')
      .addOrderBy('activity.id', 'DESC')
      .take(query.limit ?? 25)
      .skip(query.offset ?? 0)
      .getManyAndCount();
    const [users, tokens] = await Promise.all([
      this.users.find({
        select: { id: true, email: true },
        where: { id: In([...new Set(rows.map((row) => row.userId))]) },
      }),
      this.tokens.find({
        select: { id: true, name: true },
        where: { id: In([...new Set(rows.map((row) => row.tokenId))]) },
      }),
    ]);
    const emails = new Map(users.map((user) => [user.id, user.email]));
    const names = new Map(tokens.map((token) => [token.id, token.name]));

    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        userEmail: emails.get(row.userId) ?? null,
        tokenId: row.tokenId,
        tokenName: names.get(row.tokenId) ?? null,
        operation: row.operation,
        access: row.access as McpAccess,
        area: row.area,
        outcome: row.outcome,
        statusCode: row.statusCode ?? null,
        durationMs: row.durationMs,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  private async removeExpired(): Promise<void> {
    try {
      await this.repository.delete({
        createdAt: LessThan(new Date(Date.now() - MCP_ACTIVITY_RETENTION_DAYS * 24 * 60 * 60 * 1000)),
      });
    } catch (error) {
      this.logger.warn(`Could not remove old MCP activity: ${(error as Error).message}`);
    }
  }
}
