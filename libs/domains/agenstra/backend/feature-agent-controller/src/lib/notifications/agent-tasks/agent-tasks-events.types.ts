import type { AGENT_TASK_EVENTS } from './agent-tasks-events.constants';

export type AgentTaskEventType = (typeof AGENT_TASK_EVENTS)[number];
