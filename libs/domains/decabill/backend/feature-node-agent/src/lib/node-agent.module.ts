import { Module } from '@nestjs/common';

import { NodeAgentService } from './node-agent.service';

/** Root module of the Decabill node agent (application context only: no HTTP framework, no inbound API). */
@Module({
  providers: [NodeAgentService],
})
export class NodeAgentModule {}
