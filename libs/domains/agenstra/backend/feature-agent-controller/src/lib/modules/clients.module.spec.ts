import {
  ClientAgentCredentialEntity,
  ClientAgentCredentialsRepository,
  ClientAgentCredentialsService,
  ClientEntity,
  ClientUserEntity,
  LiveGateway,
  OidcClientCredentialsService,
  RevokedUserTokenEntity,
  SocketAuthService,
  UserEntity,
  UserPersonalAccessTokenEntity,
  UsersRepository,
} from '@forepath/identity/backend';
import {
  JobEnqueuer,
  ActionCenterSilenceEntity,
  InAppNotificationBusService,
  InAppNotificationRelayService,
  InAppNotificationStoreService,
} from '@forepath/shared/backend';
import { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { Global, Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { ClientsController } from '../controllers/clients.controller';
import { AgenstraAttachmentEntity } from '../entities/agenstra-attachment.entity';
import { AgentHandoffEntity } from '../entities/agent-handoff.entity';
import { AgentTaskRunEntity } from '../entities/agent-task-run.entity';
import { AgentTaskEntity } from '../entities/agent-task.entity';
import { AtlassianSiteConnectionEntity } from '../entities/atlassian-site-connection.entity';
import { ChatPlanActivityEntity } from '../entities/chat-plan-activity.entity';
import { ChatPlanEntity } from '../entities/chat-plan.entity';
import { ClientAgentAutonomyEntity } from '../entities/client-agent-autonomy.entity';
import { ClientIsolationSnapshotEntity } from '../entities/client-isolation-snapshot.entity';
import { ClientOpencodeConfigEntity } from '../entities/client-opencode-config.entity';
import { DeploymentConnectionEntity } from '../entities/deployment-connection.entity';
import { DeploymentRunEntity } from '../entities/deployment-run.entity';
import { DeploymentWorkflowEntity } from '../entities/deployment-workflow.entity';
import { EgressEventIngestCursorEntity } from '../entities/egress-event-ingest-cursor.entity';
import { ExternalImportConfigEntity } from '../entities/external-import-config.entity';
import { GlobalOpencodeConfigEntity } from '../entities/global-opencode-config.entity';
import { KnowledgeNodeEmbeddingEntity } from '../entities/knowledge-node-embedding.entity';
import { KnowledgeNodeEntity } from '../entities/knowledge-node.entity';
import { KnowledgePageActivityEntity } from '../entities/knowledge-page-activity.entity';
import { KnowledgeRelationEntity } from '../entities/knowledge-relation.entity';
import { McpOAuthPendingFlowEntity } from '../entities/mcp-oauth-pending-flow.entity';
import { OpencodeConfigSyncTargetEntity } from '../entities/opencode-config-sync-target.entity';
import { OpencodeLayerFileSyncTargetEntity } from '../entities/opencode-layer-file-sync-target.entity';
import { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';
import { OpencodeMcpServerEntity } from '../entities/opencode-mcp-server.entity';
import { OpencodeProviderEntity } from '../entities/opencode-provider.entity';
import { ProvisioningReferenceEntity } from '../entities/provisioning-reference.entity';
import { StatisticsAgentEntity } from '../entities/statistics-agent.entity';
import { StatisticsChatFilterDropEntity } from '../entities/statistics-chat-filter-drop.entity';
import { StatisticsChatFilterFlagEntity } from '../entities/statistics-chat-filter-flag.entity';
import { StatisticsChatIoEntity } from '../entities/statistics-chat-io.entity';
import { StatisticsClientUserEntity } from '../entities/statistics-client-user.entity';
import { StatisticsClientEntity } from '../entities/statistics-client.entity';
import { StatisticsEgressEventEntity } from '../entities/statistics-egress-event.entity';
import { StatisticsEntityEventEntity } from '../entities/statistics-entity-event.entity';
import { StatisticsProvisioningReferenceEntity } from '../entities/statistics-provisioning-reference.entity';
import { StatisticsUserEntity } from '../entities/statistics-user.entity';
import { TicketActivityEntity } from '../entities/ticket-activity.entity';
import { TicketAutomationLeaseEntity } from '../entities/ticket-automation-lease.entity';
import { TicketAutomationRunStepEntity } from '../entities/ticket-automation-run-step.entity';
import { TicketAutomationRunEntity } from '../entities/ticket-automation-run.entity';
import { TicketAutomationEntity } from '../entities/ticket-automation.entity';
import { TicketBodyGenerationSessionEntity } from '../entities/ticket-body-generation-session.entity';
import { TicketCommentEntity } from '../entities/ticket-comment.entity';
import { TicketEntity } from '../entities/ticket.entity';
import { UserChatSessionReadStateEntity } from '../entities/user-chat-session-read-state.entity';
import { UserEnvironmentReadStateEntity } from '../entities/user-environment-read-state.entity';
import { WorkspaceGraphSnapshotEntity } from '../entities/workspace-graph-snapshot.entity';
import { ClientsGateway } from '../gateways/clients.gateway';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { ClientsRepository } from '../repositories/clients.repository';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import { WorkspaceSearchIndexService } from '../search/workspace-search-index.service';
import { ClientAgentFileSystemProxyService } from '../services/client-agent-file-system-proxy.service';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';
import { ClientsService } from '../services/clients.service';
import { ExternalImportSyncMarkerService } from '../services/external-import-sync-marker.service';

import { AgenstraNotificationsModule } from './agenstra-notifications.module';
import { ClientsModule } from './clients.module';
import { ContextImportModule } from './context-import.module';

@Module({
  providers: [
    {
      provide: ExternalImportSyncMarkerService,
      useValue: {
        applyTicketDeleteInTransaction: jest.fn().mockResolvedValue(undefined),
        applyKnowledgeNodeDeleteInTransaction: jest.fn().mockResolvedValue(undefined),
      },
    },
  ],
  exports: [ExternalImportSyncMarkerService],
})
class StubContextImportModule {}

@Module({
  providers: [
    {
      provide: AgenstraNotificationPublisher,
      useValue: {
        publishClient: jest.fn(),
        publishTicket: jest.fn(),
        publishAgentConfigUpdated: jest.fn(),
        publish: jest.fn(),
        addListener: jest.fn(() => () => undefined),
      },
    },
    {
      provide: InAppNotificationBusService,
      useValue: { subscribe: jest.fn(() => () => undefined), publish: jest.fn() },
    },
    {
      provide: InAppNotificationRelayService,
      useValue: { publish: jest.fn(), publishLimited: jest.fn(), refreshUser: jest.fn() },
    },
    {
      provide: InAppNotificationStoreService,
      useValue: {
        list: jest.fn().mockResolvedValue({ items: [], unreadCount: 0, nextBefore: null }),
        markRead: jest.fn(),
        remove: jest.fn(),
        clear: jest.fn(),
      },
    },
  ],
  exports: [
    AgenstraNotificationPublisher,
    InAppNotificationBusService,
    InAppNotificationRelayService,
    InAppNotificationStoreService,
  ],
})
class StubAgenstraNotificationsModule {}

/** Unit test: never open real Redis connections. */
@Global()
@Module({
  providers: [{ provide: JobEnqueuer, useValue: { enqueue: jest.fn(), queue: jest.fn() } }],
  exports: [JobEnqueuer],
})
class StubQueueModule {}

describe('ClientsModule', () => {
  let module: TestingModule;
  const mockRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    count: jest.fn(),
    delete: jest.fn(),
    findByExternalIdentity: jest.fn().mockResolvedValue(null),
  };
  const mockTicketRepository = {
    ...mockRepository,
    manager: {
      transaction: jest.fn(async (fn: (em: unknown) => Promise<unknown>) => {
        const em = {
          getRepository: jest.fn(() => ({
            save: jest.fn((x: unknown) => Promise.resolve(x)),
            create: jest.fn((x: unknown) => x),
            delete: jest.fn().mockResolvedValue(undefined),
          })),
        };

        return fn(em);
      }),
      query: jest.fn().mockResolvedValue([]),
    },
    createQueryBuilder: jest.fn().mockReturnValue({
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    }),
  };

  beforeEach(async () => {
    const moduleBuilder = Test.createTestingModule({
      imports: [ClientsModule, StubQueueModule],
    })
      .overrideModule(ContextImportModule)
      .useModule(StubContextImportModule)
      .overrideModule(AgenstraNotificationsModule)
      .useModule(StubAgenstraNotificationsModule)
      .overrideProvider(RedisCacheService)
      .useValue({
        getJson: jest.fn().mockResolvedValue(null),
        setJson: jest.fn().mockResolvedValue(false),
        takeJson: jest.fn().mockResolvedValue(null),
      })
      .overrideProvider(AgenstraSearchIndexService)
      .useValue({
        upsertSafe: jest.fn().mockResolvedValue(undefined),
        deleteSafe: jest.fn().mockResolvedValue(undefined),
        isEnabled: jest.fn().mockReturnValue(false),
        searchIds: jest.fn().mockResolvedValue({ ids: [], total: 0 }),
        reindexBatch: jest.fn().mockResolvedValue({ indexed: 0, hasMore: false }),
      })
      .overrideProvider(WorkspaceSearchIndexService)
      .useValue({
        purgeAgent: jest.fn().mockResolvedValue(undefined),
        applyPathChanges: jest.fn().mockResolvedValue(undefined),
        rebuild: jest.fn().mockResolvedValue(undefined),
        getStatus: jest.fn().mockReturnValue({ status: 'missing', docCount: 0 }),
        search: jest.fn().mockResolvedValue({ status: 'missing', hits: [], total: 0 }),
      })
      .overrideProvider(getRepositoryToken(ClientEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ClientAgentCredentialEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ProvisioningReferenceEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ClientUserEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(UserEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(RevokedUserTokenEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(UserPersonalAccessTokenEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsUserEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsClientEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsAgentEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsProvisioningReferenceEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsClientUserEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsChatIoEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsChatFilterDropEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsChatFilterFlagEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsEntityEventEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(TicketEntity))
      .useValue(mockTicketRepository)
      .overrideProvider(getRepositoryToken(TicketCommentEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(TicketActivityEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(TicketBodyGenerationSessionEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(TicketAutomationEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(TicketAutomationRunEntity))
      .useValue(mockTicketRepository)
      .overrideProvider(getRepositoryToken(TicketAutomationLeaseEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(TicketAutomationRunStepEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ChatPlanEntity))
      .useValue(mockTicketRepository)
      .overrideProvider(getRepositoryToken(ChatPlanActivityEntity))
      .useValue(mockTicketRepository)
      .overrideProvider(getRepositoryToken(AgentTaskEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentTaskRunEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentHandoffEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgenstraAttachmentEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ClientAgentAutonomyEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(KnowledgeNodeEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(KnowledgeNodeEmbeddingEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(KnowledgeRelationEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(KnowledgePageActivityEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(UserChatSessionReadStateEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(UserEnvironmentReadStateEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(GlobalOpencodeConfigEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ClientOpencodeConfigEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(OpencodeProviderEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(OpencodeMcpServerEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(McpOAuthPendingFlowEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(OpencodeLayerFileEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(OpencodeLayerFileSyncTargetEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ActionCenterSilenceEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(OpencodeConfigSyncTargetEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(StatisticsEgressEventEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(EgressEventIngestCursorEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ClientIsolationSnapshotEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(WorkspaceGraphSnapshotEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AtlassianSiteConnectionEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(ExternalImportConfigEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(DeploymentConnectionEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(DeploymentWorkflowEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(DeploymentRunEntity))
      .useValue(mockRepository)
      .overrideProvider(UsersRepository)
      .useValue(mockRepository)
      // Its bus is global in the application
      .overrideProvider(LiveGateway)
      .useValue({});

    module = await moduleBuilder.compile();
  });

  afterEach(async () => {
    if (module) {
      await module.close();
    }
  });

  it('should be defined', () => {
    expect(module).toBeDefined();
  });

  it('should provide ClientsService', () => {
    const service = module.get<ClientsService>(ClientsService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(ClientsService);
  });

  it('should provide ClientsRepository', () => {
    const repository = module.get<ClientsRepository>(ClientsRepository);

    expect(repository).toBeDefined();
    expect(repository).toBeInstanceOf(ClientsRepository);
  });

  it('should provide ClientsController', () => {
    const controller = module.get<ClientsController>(ClientsController);

    expect(controller).toBeDefined();
    expect(controller).toBeInstanceOf(ClientsController);
  });

  it('should export ClientsService', () => {
    const service = module.get<ClientsService>(ClientsService);

    expect(service).toBeDefined();
  });

  it('should export ClientsRepository', () => {
    const repository = module.get<ClientsRepository>(ClientsRepository);

    expect(repository).toBeDefined();
  });

  it('should provide OidcClientCredentialsService', () => {
    const service = module.get<OidcClientCredentialsService>(OidcClientCredentialsService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(OidcClientCredentialsService);
  });

  it('should export OidcClientCredentialsService', () => {
    const service = module.get<OidcClientCredentialsService>(OidcClientCredentialsService);

    expect(service).toBeDefined();
  });

  it('should provide ClientAgentProxyService', () => {
    const service = module.get<ClientAgentProxyService>(ClientAgentProxyService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(ClientAgentProxyService);
  });

  it('should export ClientAgentProxyService', () => {
    const service = module.get<ClientAgentProxyService>(ClientAgentProxyService);

    expect(service).toBeDefined();
  });

  it('should provide ClientsGateway', () => {
    const gw = module.get<ClientsGateway>(ClientsGateway);

    expect(gw).toBeDefined();
    expect(gw).toBeInstanceOf(ClientsGateway);
  });

  it('should export ClientsGateway', () => {
    const gw = module.get<ClientsGateway>(ClientsGateway);

    expect(gw).toBeDefined();
  });

  it('should provide ClientAgentCredentialsRepository', () => {
    const repository = module.get<ClientAgentCredentialsRepository>(ClientAgentCredentialsRepository);

    expect(repository).toBeDefined();
    expect(repository).toBeInstanceOf(ClientAgentCredentialsRepository);
  });

  it('should provide ClientAgentCredentialsService', () => {
    const service = module.get<ClientAgentCredentialsService>(ClientAgentCredentialsService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(ClientAgentCredentialsService);
  });

  it('should export ClientAgentCredentialsService', () => {
    const service = module.get<ClientAgentCredentialsService>(ClientAgentCredentialsService);

    expect(service).toBeDefined();
  });

  it('should provide ClientAgentFileSystemProxyService', () => {
    const service = module.get<ClientAgentFileSystemProxyService>(ClientAgentFileSystemProxyService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(ClientAgentFileSystemProxyService);
  });

  it('should export ClientAgentFileSystemProxyService', () => {
    const service = module.get<ClientAgentFileSystemProxyService>(ClientAgentFileSystemProxyService);

    expect(service).toBeDefined();
  });

  it('should provide SocketAuthService', () => {
    const service = module.get<SocketAuthService>(SocketAuthService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(SocketAuthService);
  });

  it('should provide SocketAuthService with optional OIDC dependencies', () => {
    const service = module.get<SocketAuthService>(SocketAuthService);

    expect(service).toBeDefined();
    // SocketAuthService should be instantiated even if OIDC is not configured
    expect(service).toBeInstanceOf(SocketAuthService);
  });
});
