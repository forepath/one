import {
  ControllerSettingsOverrideEntity,
  EgressEventIngestCursorEntity,
  ClientIsolationSnapshotEntity,
  WorkspaceGraphSnapshotEntity,
  ProvisioningReferenceEntity,
  StatisticsAgentEntity,
  StatisticsChatFilterDropEntity,
  StatisticsChatFilterFlagEntity,
  StatisticsChatIoEntity,
  StatisticsClientEntity,
  StatisticsClientUserEntity,
  StatisticsEgressEventEntity,
  StatisticsEntityEventEntity,
  StatisticsProvisioningReferenceEntity,
  StatisticsUserEntity,
  ClientAgentAutonomyEntity,
  AtlassianSiteConnectionEntity,
  DeploymentConnectionEntity,
  DeploymentRunEntity,
  DeploymentWorkflowEntity,
  ExternalImportConfigEntity,
  ExternalImportSyncMarkerEntity,
  KnowledgeNodeEntity,
  KnowledgeNodeEmbeddingEntity,
  KnowledgePageActivityEntity,
  KnowledgeRelationEntity,
  TicketActivityEntity,
  TicketAutomationLeaseEntity,
  TicketAutomationRunEntity,
  TicketAutomationRunStepEntity,
  TicketAutomationEntity,
  ChatPlanActivityEntity,
  ChatPlanEntity,
  AgentTaskEntity,
  AgentTaskRunEntity,
  AgentHandoffEntity,
  AgenstraAttachmentEntity,
  TicketBodyGenerationSessionEntity,
  TicketCommentEntity,
  TicketEntity,
  UserChatSessionReadStateEntity,
  UserEnvironmentReadStateEntity,
  GlobalOpencodeConfigEntity,
  ClientOpencodeConfigEntity,
  OpencodeProviderEntity,
  OpencodeMcpServerEntity,
  McpOAuthPendingFlowEntity,
  OpencodeLayerFileEntity,
  OpencodeLayerFileSyncTargetEntity,
  OpencodeConfigSyncTargetEntity,
} from '@forepath/agenstra/backend/feature-agent-controller';
import {
  ClientAgentCredentialEntity,
  ClientEntity,
  ClientUserEntity,
  RevokedUserTokenEntity,
  UserEntity,
  UserPersonalAccessTokenEntity,
  IdentityAppEntity,
  IdentityAppGrantEntity,
  IdentityAppSessionEntity,
  IdentityAppAuthorizationCodeEntity,
  IdentityRefreshSessionEntity,
  UserAuthAttemptEntity,
  ExternalAuthStateEntity,
  UserWebAuthnCredentialEntity,
  UserBackupCodeEntity,
  McpSettingsEntity,
  McpActivityEntity,
} from '@forepath/identity/backend';
import {
  ActionCenterSilenceEntity,
  InAppNotificationEntity,
  InAppNotificationRecipientEntity,
  WebhookDeliveryEntity,
  WebhookEndpointEntity,
  EmailDeliveryEntity,
} from '@forepath/shared/backend';
import { CorrelationAwareTypeOrmLogger } from '@forepath/shared/backend/util-http-context';
import { DataSource, DataSourceOptions } from 'typeorm';

function parseTypeOrmLogLevelsFromEnv(
  raw: string | undefined,
): ('query' | 'schema' | 'error' | 'warn' | 'info' | 'log' | 'migration')[] {
  const allow = new Set(['query', 'schema', 'error', 'warn', 'info', 'log', 'migration']);
  const parts = (raw ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
    .filter((v) => allow.has(v));

  return parts as ('query' | 'schema' | 'error' | 'warn' | 'info' | 'log' | 'migration')[];
}

/**
 * Shared TypeORM configuration used by both NestJS app and CLI migrations.
 * This ensures consistent database configuration across all contexts.
 *
 * Note: synchronize: true enables automatic schema synchronization from entities.
 * This is different from migrations - synchronize auto-creates/updates schema,
 * while migrations run SQL files. If using migrations, set synchronize: false.
 */
export const typeormConfig: DataSourceOptions = {
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USERNAME || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_DATABASE || 'agent_manager',
  entities: [
    ClientEntity,
    ClientAgentCredentialEntity,
    ClientUserEntity,
    ProvisioningReferenceEntity,
    UserEntity,
    RevokedUserTokenEntity,
    UserPersonalAccessTokenEntity,
    IdentityAppEntity,
    IdentityAppGrantEntity,
    IdentityAppSessionEntity,
    IdentityAppAuthorizationCodeEntity,
    IdentityRefreshSessionEntity,
    UserAuthAttemptEntity,
    ExternalAuthStateEntity,
    UserWebAuthnCredentialEntity,
    UserBackupCodeEntity,
    McpSettingsEntity,
    McpActivityEntity,
    StatisticsUserEntity,
    StatisticsClientEntity,
    StatisticsAgentEntity,
    StatisticsProvisioningReferenceEntity,
    StatisticsClientUserEntity,
    StatisticsChatIoEntity,
    StatisticsChatFilterDropEntity,
    StatisticsChatFilterFlagEntity,
    StatisticsEgressEventEntity,
    StatisticsEntityEventEntity,
    EgressEventIngestCursorEntity,
    ClientIsolationSnapshotEntity,
    WorkspaceGraphSnapshotEntity,
    TicketEntity,
    TicketCommentEntity,
    TicketActivityEntity,
    TicketBodyGenerationSessionEntity,
    TicketAutomationEntity,
    TicketAutomationRunEntity,
    TicketAutomationLeaseEntity,
    TicketAutomationRunStepEntity,
    ChatPlanEntity,
    ChatPlanActivityEntity,
    AgentTaskEntity,
    AgentTaskRunEntity,
    AgentHandoffEntity,
    AgenstraAttachmentEntity,
    ClientAgentAutonomyEntity,
    AtlassianSiteConnectionEntity,
    DeploymentConnectionEntity,
    DeploymentWorkflowEntity,
    DeploymentRunEntity,
    ExternalImportConfigEntity,
    ExternalImportSyncMarkerEntity,
    KnowledgeNodeEntity,
    KnowledgeNodeEmbeddingEntity,
    KnowledgePageActivityEntity,
    KnowledgeRelationEntity,
    UserChatSessionReadStateEntity,
    UserEnvironmentReadStateEntity,
    GlobalOpencodeConfigEntity,
    ClientOpencodeConfigEntity,
    OpencodeProviderEntity,
    OpencodeMcpServerEntity,
    McpOAuthPendingFlowEntity,
    OpencodeLayerFileEntity,
    OpencodeLayerFileSyncTargetEntity,
    OpencodeConfigSyncTargetEntity,
    WebhookEndpointEntity,
    WebhookDeliveryEntity,
    EmailDeliveryEntity,
    ControllerSettingsOverrideEntity,
    ActionCenterSilenceEntity,
    InAppNotificationEntity,
    InAppNotificationRecipientEntity,
  ],
  migrations: [
    'src/migrations/*.js',
    'apps/agenstra/backend-agent-controller/src/migrations/*.ts',
    'libs/domains/identity/backend/util-auth/src/lib/migrations/*.ts',
    'libs/domains/shared/backend/feature-notifications/src/lib/migrations/*.ts',
    'libs/domains/shared/backend/feature-action-center/src/lib/migrations/*.ts',
  ],
  synchronize: false,
  logging:
    process.env.NODE_ENV === 'development'
      ? parseTypeOrmLogLevelsFromEnv(process.env.TYPEORM_LOGGING).length
        ? parseTypeOrmLogLevelsFromEnv(process.env.TYPEORM_LOGGING)
        : ['warn', 'error']
      : false,
  logger: new CorrelationAwareTypeOrmLogger(),
};

/**
 * TypeORM DataSource configuration for CLI operations.
 * This file is used by TypeORM CLI for generating and running migrations.
 *
 * Note: TypeORM CLI uses ts-node, which requires tsconfig-paths/register
 * to resolve path aliases. The migration commands set TS_NODE_PROJECT
 * to use tsconfig.migrations.json which includes path mapping configuration.
 */
export default new DataSource(typeormConfig);
