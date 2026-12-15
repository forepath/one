import 'reflect-metadata';

import { NodeAgentModule } from '@forepath/decabill/backend/feature-node-agent';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

// Last line of defence: an unexpected rejection is logged instead of killing the agent (systemd would restart it, but
// a crash loop must not depend on that).
process.on('unhandledRejection', (reason: unknown) => {
  Logger.error(`Unhandled rejection: ${reason instanceof Error ? reason.message : String(reason)}`, 'NodeAgent');
});

/**
 * Decabill node agent: runs on provisioned servers (systemd unit `decabill-node-agent`), connects out to the billing
 * API and executes the node operations queued for this server. No HTTP framework and no inbound API: the only
 * listener is the agent's own TLS probe endpoint (see NodeAgentService).
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(NodeAgentModule, { bufferLogs: false });

  app.enableShutdownHooks();
}

bootstrap().catch((error: unknown) => {
  Logger.error(`Node agent failed to start: ${(error as Error).message}`, 'Bootstrap');
  process.exit(1);
});
