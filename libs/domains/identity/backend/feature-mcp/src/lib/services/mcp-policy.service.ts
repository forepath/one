import { getMissingPatScopes, McpSettingsEntity, usesLocalUserAccounts } from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import type { McpAccess, McpOperation } from '../catalog/mcp-catalog.types';
import type { McpUnavailableReason, UpdateMcpSettingsDto } from '../dto/mcp-settings.dto';
import type { McpPrincipal } from '../mcp-module.options';

export type McpPolicy = Pick<
  McpSettingsEntity,
  'enabled' | 'allowRead' | 'allowWrite' | 'allowDelete' | 'disabledAreas' | 'disabledOperations'
> & { updatedAt: Date | null };

export const DEFAULT_MCP_POLICY: Readonly<McpPolicy> = {
  enabled: true,
  allowRead: true,
  allowWrite: true,
  allowDelete: true,
  disabledAreas: [],
  disabledOperations: [],
  updatedAt: null,
};

/** What administrators allow through the MCP server. Read from the database on every request: changes apply at once. */
@Injectable()
export class McpPolicyService {
  constructor(@InjectRepository(McpSettingsEntity) private readonly repository: Repository<McpSettingsEntity>) {}

  async getPolicy(tenantId: string = getTenantIdOrDefault()): Promise<McpPolicy> {
    return (await this.repository.findOne({ where: { tenantId } })) ?? { ...DEFAULT_MCP_POLICY };
  }

  async update(
    changes: UpdateMcpSettingsDto,
    userId: string | null,
  ): Promise<{ policy: McpPolicy; changedFields: string[] }> {
    const tenantId = getTenantIdOrDefault();
    const before = await this.getPolicy(tenantId);
    const next = {
      enabled: changes.enabled ?? before.enabled,
      allowRead: changes.allowRead ?? before.allowRead,
      allowWrite: changes.allowWrite ?? before.allowWrite,
      allowDelete: changes.allowDelete ?? before.allowDelete,
      disabledAreas: normalizeList(changes.disabledAreas ?? before.disabledAreas),
      disabledOperations: normalizeList(changes.disabledOperations ?? before.disabledOperations),
    };
    const changedFields = (Object.keys(next) as Array<keyof typeof next>).filter(
      (key) => JSON.stringify(next[key]) !== JSON.stringify(before[key]),
    );

    if (changedFields.length > 0) {
      await this.repository.upsert({ tenantId, ...next, updatedByUserId: userId, updatedAt: new Date() }, ['tenantId']);
    }

    return { policy: await this.getPolicy(tenantId), changedFields };
  }
}

function normalizeList(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
}

/** Why the MCP server cannot be used in this installation, whatever the administrators set. */
export function getMcpUnavailableReason(): McpUnavailableReason | null {
  if (process.env.MCP_ENABLED?.trim().toLowerCase() === 'false') {
    return 'operator';
  }

  return usesLocalUserAccounts() ? null : 'authentication_method';
}

export function isAccessAllowed(policy: McpPolicy, access: McpAccess): boolean {
  return { read: policy.allowRead, write: policy.allowWrite, delete: policy.allowDelete }[access];
}

export function isAllowedByPolicy(policy: McpPolicy, operation: McpOperation): boolean {
  return (
    policy.enabled &&
    isAccessAllowed(policy, operation.access) &&
    !policy.disabledAreas.includes(operation.area) &&
    !policy.disabledOperations.includes(operation.id)
  );
}

/** Scopes the token lacks; the API checks them again on every call. */
export function missingScopes(principal: McpPrincipal, operation: McpOperation): string[] {
  return getMissingPatScopes(principal.scopes, operation.scopes);
}

export function hasRequiredRole(principal: McpPrincipal, operation: McpOperation): boolean {
  return operation.roles.length === 0 || operation.roles.includes(principal.role);
}
