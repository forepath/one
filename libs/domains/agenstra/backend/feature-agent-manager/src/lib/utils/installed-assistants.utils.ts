import { DEFAULT_ASSISTANT_TYPE } from '@agenstra/agents-api';

/** Filled while the application starts. The checks of requests cannot ask a service. */
const installed = new Set<string>();

export function registerInstalledAssistant(type: string): void {
  installed.add(type);
}

/** Types that environments can have. */
export function listInstalledAssistants(): string[] {
  return installed.size > 0 ? [...installed] : [DEFAULT_ASSISTANT_TYPE];
}
