import { ClientDeploymentsController } from '../../controllers/client-deployments.controller';
import { DeploymentConnectionsController } from '../../controllers/deployment-connections.controller';
import { DeploymentConnectionEntity } from '../../entities/deployment-connection.entity';
import { DeploymentRunEntity } from '../../entities/deployment-run.entity';
import { DeploymentWorkflowEntity } from '../../entities/deployment-workflow.entity';
import { DeploymentProviderRegistry } from '../../providers/deployment/deployment-provider.registry';
import { AgentDeploymentRequestHandlerService } from '../../services/agent-deployment-request-handler.service';
import { AgentDeploymentSourcesService } from '../../services/agent-deployment-sources.service';
import { DeploymentConnectionsService } from '../../services/deployment-connections.service';
import { DeploymentRealtimeRelayService } from '../../services/deployment-realtime-relay.service';
import { DeploymentRealtimeService } from '../../services/deployment-realtime.service';
import { DeploymentRunsService } from '../../services/deployment-runs.service';
import { DeploymentWorkflowsService } from '../../services/deployment-workflows.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `deployments` adds to the module. */
export const DEPLOYMENTS_PARTS: ModuleParts = {
  entities: [DeploymentConnectionEntity, DeploymentWorkflowEntity, DeploymentRunEntity],
  controllers: [DeploymentConnectionsController, ClientDeploymentsController],
  providers: [
    DeploymentProviderRegistry,
    DeploymentConnectionsService,
    DeploymentWorkflowsService,
    DeploymentRunsService,
    DeploymentRealtimeService,
    DeploymentRealtimeRelayService,
    AgentDeploymentSourcesService,
    AgentDeploymentRequestHandlerService,
  ],
  exports: [DeploymentRunsService, DeploymentConnectionsService],
};
