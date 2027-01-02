import agents from '@agenstra/agents-manager';
import containers from '@agenstra/containers-manager';
import type { Registration } from '@forepath/shared/backend/util-contributors';

/** Business areas of the agent manager that are libraries of their own. The others are part of the feature library. */
export const AREAS: readonly Registration[] = [agents, containers];
