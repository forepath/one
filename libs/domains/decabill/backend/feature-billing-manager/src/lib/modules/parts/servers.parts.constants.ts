import { AvailabilityController } from '../../controllers/availability.controller';
import { AvailabilitySnapshotEntity } from '../../entities/availability-snapshot.entity';
import { ProviderPriceSnapshotEntity } from '../../entities/provider-price-snapshot.entity';
import { NodeAgentController, AdminNodeAgentsController } from '../../node-agents/controllers/node-agents.controller';
import { PublicNodeAgentController } from '../../node-agents/controllers/public-node-agent.controller';
import { NodeActionEntity } from '../../node-agents/entities/node-action.entity';
import { NodeAgentMetricSampleEntity } from '../../node-agents/entities/node-agent-metric-sample.entity';
import { NodeAgentServerKeyEntity } from '../../node-agents/entities/node-agent-server-key.entity';
import { NodeAgentEntity } from '../../node-agents/entities/node-agent.entity';
import { NodeAgentGateway } from '../../node-agents/node-agent.gateway';
import { NodeActionsRepository } from '../../node-agents/repositories/node-actions.repository';
import {
  NodeAgentServerKeysRepository,
  NodeAgentMetricSamplesRepository,
} from '../../node-agents/repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../../node-agents/repositories/node-agents.repository';
import { NodeActionsService } from '../../node-agents/services/node-actions.service';
import { NodeAgentAdminService } from '../../node-agents/services/node-agent-admin.service';
import { NodeAgentBundleService } from '../../node-agents/services/node-agent-bundle.service';
import { NodeAgentBusService } from '../../node-agents/services/node-agent-bus.service';
import { NodeAgentEnrollmentService } from '../../node-agents/services/node-agent-enrollment.service';
import { NodeAgentInstallerService } from '../../node-agents/services/node-agent-installer.service';
import { NodeAgentMaintenanceJobHandler } from '../../node-agents/services/node-agent-maintenance.job-handler';
import { NodeAgentServerKeyService } from '../../node-agents/services/node-agent-server-key.service';
import { NodeAgentSessionsService } from '../../node-agents/services/node-agent-sessions.service';
import { NodeAgentTransportService } from '../../node-agents/services/node-agent-transport.service';
import { AvailabilitySnapshotsRepository } from '../../repositories/availability-snapshots.repository';
import { ProviderPriceSnapshotsRepository } from '../../repositories/provider-price-snapshots.repository';
import { PublicScriptPayloadsController } from '../../servers/controllers/public-script-payloads.controller';
import { ScriptPayloadEntity } from '../../servers/entities/script-payload.entity';
import { ScriptPayloadsRepository } from '../../servers/repositories/script-payloads.repository';
import { ScriptDeliveryService } from '../../servers/services/script-delivery.service';
import { AvailabilityService } from '../../services/availability.service';
import { OsImageSelectionService } from '../../services/os-image-selection.service';
import { ProviderCatalogDispatchService } from '../../services/provider-catalog-dispatch.service';
import { ProviderLocationsService } from '../../services/provider-locations.service';
import { ProviderPricingService } from '../../services/provider-pricing.service';
import { ProviderServerTypesService } from '../../services/provider-server-types.service';
import { ProvisioningDispatchService } from '../../services/provisioning-dispatch.service';
import { SshHostKeyPinService } from '../../services/ssh-host-key-pin.service';
import type { AreaModuleParts } from '../types/area-module-parts.types';

/** Parts of the billing module for servers. */
export const SERVERS_PARTS = {
  controllers: {
    nodeAgents: [PublicNodeAgentController, NodeAgentController, AdminNodeAgentsController],
    scriptPayloads: [PublicScriptPayloadsController],
    availability: [AvailabilityController],
  },
  entities: {
    nodeAgents: [NodeAgentEntity, NodeAgentServerKeyEntity, NodeActionEntity, NodeAgentMetricSampleEntity],
    scriptPayloads: [ScriptPayloadEntity],
    prices: [ProviderPriceSnapshotEntity],
    availability: [AvailabilitySnapshotEntity],
  },
  providers: [
    AvailabilityService,
    ScriptDeliveryService,
    ProvisioningDispatchService,
    ProviderCatalogDispatchService,
    NodeAgentsRepository,
    NodeActionsRepository,
    NodeAgentServerKeysRepository,
    NodeAgentMetricSamplesRepository,
    NodeAgentBusService,
    NodeAgentServerKeyService,
    NodeAgentBundleService,
    NodeAgentEnrollmentService,
    NodeAgentInstallerService,
    NodeActionsService,
    NodeAgentSessionsService,
    NodeAgentTransportService,
    NodeAgentAdminService,
    NodeAgentMaintenanceJobHandler,
    NodeAgentGateway,
    ProviderServerTypesService,
    ProviderLocationsService,
    OsImageSelectionService,
    ProviderPricingService,
    AvailabilitySnapshotsRepository,
    ProviderPriceSnapshotsRepository,
    ScriptPayloadsRepository,
  ],
  lateProviders: [SshHostKeyPinService],
  exports: [
    NodeAgentsRepository,
    ScriptDeliveryService,
    NodeAgentMaintenanceJobHandler,
    NodeAgentAdminService,
    NodeAgentInstallerService,
    NodeActionsService,
    AvailabilityService,
    ProvisioningDispatchService,
    ProviderCatalogDispatchService,
    ProviderPricingService,
    AvailabilitySnapshotsRepository,
    ProviderPriceSnapshotsRepository,
  ],
} satisfies AreaModuleParts;
