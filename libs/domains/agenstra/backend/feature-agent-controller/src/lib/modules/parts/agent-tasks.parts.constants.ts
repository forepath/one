import { AgentTasksController } from '../../controllers/agent-tasks.controller';
import { AgentHandoffEntity } from '../../entities/agent-handoff.entity';
import { AgentTaskRunEntity } from '../../entities/agent-task-run.entity';
import { AgentTaskEntity } from '../../entities/agent-task.entity';
import { AgentHandoffRequestHandlerService } from '../../services/agent-handoff-request-handler.service';
import { AgentHandoffRunnerService } from '../../services/agent-handoff-runner.service';
import { AgentHandoffsService } from '../../services/agent-handoffs.service';
import { AgentTaskChatSyncService } from '../../services/agent-task-chat-sync.service';
import { AgentTaskRealtimeService } from '../../services/agent-task-realtime.service';
import { AgentTaskRequestHandlerService } from '../../services/agent-task-request-handler.service';
import { AgentTaskRunnerService } from '../../services/agent-task-runner.service';
import { AgentTasksService } from '../../services/agent-tasks.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `agent-tasks` adds to the module. */
export const AGENT_TASKS_PARTS: ModuleParts = {
  entities: [AgentTaskEntity, AgentTaskRunEntity, AgentHandoffEntity],
  controllers: [AgentTasksController],
  providers: [
    AgentTasksService,
    AgentTaskRunnerService,
    AgentTaskRequestHandlerService,
    AgentTaskRealtimeService,
    AgentTaskChatSyncService,
    AgentHandoffsService,
    AgentHandoffRunnerService,
    AgentHandoffRequestHandlerService,
  ],
  exports: [AgentTaskRunnerService, AgentHandoffRunnerService],
};
