import type { AgentCreationPart, AgentLifecycleHook } from '@agenstra/agents-api';
import { Injectable } from '@nestjs/common';

import { VNC_WEBSOCKIFY_PORT } from '../../constants/vnc.constants';

/** The screen of an environment. Moves with the area `virtual-desktop`. */
@Injectable()
export class VirtualDesktopOfAgentsService implements AgentLifecycleHook {
  readonly key = 'virtual-desktop';

  planCreation(): AgentCreationPart {
    return { ports: [VNC_WEBSOCKIFY_PORT] };
  }
}
