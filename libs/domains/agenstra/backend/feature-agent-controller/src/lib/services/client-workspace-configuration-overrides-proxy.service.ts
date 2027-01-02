import {
  isWorkspaceConfigurationSecret,
  UpsertWorkspaceConfigurationOverrideDto,
  WorkspaceConfigurationSettingKey,
  WorkspaceConfigurationSettingResponseDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import { AGENT_MANAGER_CALL_FAILED } from '../constants/agent-manager.constants';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import type { RelativeAgentManagerCall } from '../types/agent-manager-call.types';
import { messageOf } from '../utils/agent-manager-answers.utils';

@Injectable()
export class ClientWorkspaceConfigurationOverridesProxyService {
  private readonly logger = new Logger(ClientWorkspaceConfigurationOverridesProxyService.name);

  constructor(
    private readonly manager: AgentManagerClient,
    @Optional() private readonly notificationPublisher?: AgenstraNotificationPublisher,
  ) {}

  private async makeRequest<T>(clientId: string, { url = '', ...call }: RelativeAgentManagerCall): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      { ...call, path: `/configuration-overrides${url}` },
      {
        logger: this.logger,
        refusalSubject: 'Configuration override request',
        plainMessages: true,
        onFailure: (error, url) => {
          const message = messageOf(error.response?.data) || error.message || AGENT_MANAGER_CALL_FAILED;

          this.logger.error(`Configuration override proxy error for ${url}: ${message}`);
          throw new BadRequestException(message);
        },
      },
    );
  }

  async getConfigurationOverrides(clientId: string): Promise<WorkspaceConfigurationSettingResponseDto[]> {
    return await this.makeRequest<WorkspaceConfigurationSettingResponseDto[]>(clientId, {
      method: 'GET',
    });
  }

  async upsertConfigurationOverride(
    clientId: string,
    settingKey: string,
    dto: UpsertWorkspaceConfigurationOverrideDto,
    updatedByUserId?: string | null,
  ): Promise<WorkspaceConfigurationSettingResponseDto> {
    const result = await this.makeRequest<WorkspaceConfigurationSettingResponseDto>(clientId, {
      method: 'PUT',
      url: `/${encodeURIComponent(settingKey)}`,
      data: dto,
    });

    this.publishSettingChanged('setting.updated', clientId, settingKey, updatedByUserId, result?.isSecret);

    return result;
  }

  async deleteConfigurationOverride(
    clientId: string,
    settingKey: string,
    updatedByUserId?: string | null,
  ): Promise<void> {
    await this.makeRequest<void>(clientId, {
      method: 'DELETE',
      url: `/${encodeURIComponent(settingKey)}`,
    });
    this.publishSettingChanged('setting.deleted', clientId, settingKey, updatedByUserId);
  }

  /** Key and metadata only: override values (incl. credentials) are never published. */
  private publishSettingChanged(
    type: 'setting.updated' | 'setting.deleted',
    clientId: string,
    settingKey: string,
    updatedByUserId?: string | null,
    isSecret?: boolean,
  ): void {
    this.notificationPublisher?.publishSetting(type, {
      key: settingKey,
      category: null,
      layer: 'workspace',
      clientId,
      isSecret: isSecret ?? isWorkspaceConfigurationSecret(settingKey as WorkspaceConfigurationSettingKey),
      updatedByUserId: updatedByUserId ?? null,
    });
  }
}
