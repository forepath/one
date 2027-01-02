import {
  AGENSTRA_CONTROLLER_APPLICATION,
  assertProductionClientEndpointAllowlistConfigured,
  getMcpOAuthCallbackGlobalPrefixExcludes,
  OPENAI_COMPATIBLE_CHAT_ID_HEADER,
  OPENAI_COMPATIBLE_MAX_BODY_SIZE,
  OPENAI_COMPATIBLE_ROUTE_PATTERN,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { configureTrustProxy, createOriginAllowlistMiddleware, getMtlsHttpsOptions } from '@forepath/identity/backend';
import { createMcpBodyMiddleware, registerMcpOpenApiDocument } from '@forepath/identity/backend/feature-mcp';
import { assertProductionEncryptionKeyOrExit } from '@forepath/shared/backend';
import {
  assertBullBoardAuthConfigured,
  getBullBoardGlobalPrefixExcludes,
  getQueueRole,
  readBullBoardAuthConfig,
  readBullBoardPath,
  shouldEnableBullBoard,
  runPendingMigrationsIfRoleAllows,
  shouldRunApiHttp,
  shouldRunMigrations,
} from '@forepath/shared/backend';
import { reportPackages } from '@forepath/shared/backend/util-contributor-packages';
import { contributorMigrationsOf, runContributorMigrations } from '@forepath/shared/backend/util-contributors';
import {
  CorrelationAwareConsoleLogger,
  CorrelationAwareSocketIoAdapter,
  createCorrelationIdMiddleware,
  registerAxiosCorrelationIdPropagation,
  SafeExceptionFilter,
} from '@forepath/shared/backend/util-http-context';
import {
  getOtelMetricsGlobalPrefixExcludes,
  isOtelEffectivelyEnabled,
  logOtelStartupStatus,
  resolveOtelRuntimeConfig,
  shutdownOtelSdk,
  startOtelSdk,
} from '@forepath/shared/backend/util-otel';
import {
  buildApiCorsOptions,
  createApiSecurityHeadersMiddleware,
  disableExpressFingerprinting,
} from '@forepath/shared/backend/util-security';
import { assertProductionWebhookEscapeHatchesDisabled } from '@forepath/shared/backend/util-webhook';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import axios from 'axios';
import * as express from 'express';
import { DataSource } from 'typeorm';

import { AppModule } from './app/app.module';
import { MCP_OAUTH_CALLBACK_HTML_PATH_PATTERN } from './html-routes';
import { loadPackages } from './packages/load-packages';
import { createRegistrations } from './registrations';
import { preloadControllerSettingsOverrides } from './settings-overrides.preload';
import { typeormConfig } from './typeorm.config';

/**
 * Agent file PUT always carries raw bytes. Match by route, not Content-Type —
 * browsers send many MIME types (text/markdown, audio/mpeg, …) and an allowlist
 * silently drops the body for anything unlisted.
 */
function shouldParseAgentFileRawBody(req: express.Request): boolean {
  if (req.method !== 'PUT') {
    return false;
  }

  // /api/clients/:clientId/agents/:agentId/files/...
  return /\/api\/clients\/[^/]+\/agents\/[^/]+\/files\//.test(req.path);
}

export async function bootstrap(): Promise<void> {
  const appLogger = new CorrelationAwareConsoleLogger({ json: true, colors: false });

  Logger.overrideLogger(appLogger);
  registerAxiosCorrelationIdPropagation(axios);

  const otelConfig = resolveOtelRuntimeConfig(process.env, 'agenstra-agent-controller');

  logOtelStartupStatus(appLogger, otelConfig);

  if (isOtelEffectivelyEnabled(otelConfig)) {
    startOtelSdk(otelConfig);
    process.on('SIGTERM', () => {
      void shutdownOtelSdk();
    });
  }

  assertProductionEncryptionKeyOrExit(new Logger('EncryptionKey'));
  assertProductionClientEndpointAllowlistConfigured(new Logger('ClientEndpointAllowlist'));
  assertProductionWebhookEscapeHatchesDisabled(new Logger('WebhookSafety'));

  await preloadControllerSettingsOverrides(createRegistrations());

  const installed = await loadPackages();

  reportPackages(installed.packages, new Logger('Packages'));

  const registrations = createRegistrations(installed);

  if (installed.external.length > 0) await preloadControllerSettingsOverrides(registrations);

  for (const [key, document] of registrations.openapi) registerMcpOpenApiDocument(key, document);

  const role = getQueueRole();

  assertBullBoardAuthConfigured(appLogger);

  const runHttp = shouldRunApiHttp(role) || shouldEnableBullBoard(role);

  if (!runHttp) {
    const context = await NestFactory.createApplicationContext(AppModule.register(registrations), {
      logger: appLogger,
    });

    Logger.log(`Agent controller queue process started (QUEUE_ROLE=${role})`);
    await context.init();

    return;
  }

  // Opt-in native TLS listener requesting client certificates (AUTHENTICATION_METHOD=mtls + MTLS_SERVER_CERT/KEY).
  const httpsOptions = getMtlsHttpsOptions();
  const app = await NestFactory.create(AppModule.register(registrations), {
    logger: appLogger,
    bodyParser: false,
    httpsOptions,
  });
  const scheme = httpsOptions ? 'https' : 'http';
  const httpLogger = new Logger('HTTP');

  app.use(
    createCorrelationIdMiddleware({
      log: (message: string) => httpLogger.log(message),
    }),
  );
  disableExpressFingerprinting(app.getHttpAdapter().getInstance());
  app.use(
    createApiSecurityHeadersMiddleware({
      htmlPathPrefixes: shouldEnableBullBoard(role) ? [readBullBoardPath()] : [],
      htmlPathPatterns: [MCP_OAUTH_CALLBACK_HTML_PATH_PATTERN],
    }),
  );
  // Opt-in (TRUST_PROXY): real client addresses for rate limits behind a reverse proxy.
  configureTrustProxy(app.getHttpAdapter().getInstance());
  app.use(createOriginAllowlistMiddleware(new Logger('OriginAllowlist')));
  app.useWebSocketAdapter(new CorrelationAwareSocketIoAdapter(app));

  const cors = buildApiCorsOptions({
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Correlation-Id',
      'X-Request-Id',
      'Range',
      'Content-Range',
      'X-File-Type',
      'X-Upload-Id',
      'Content-Disposition',
      OPENAI_COMPATIBLE_CHAT_ID_HEADER,
    ],
    exposedHeaders: [
      'Accept-Ranges',
      'Content-Range',
      'Content-Length',
      'X-Content-Range',
      'X-File-Type',
      'Content-Disposition',
      'X-Correlation-Id',
      OPENAI_COMPATIBLE_CHAT_ID_HEADER,
    ],
  });

  app.enableCors(cors.options);

  if (cors.resolved.mode === 'disabled') {
    Logger.warn(`⚠️  ${cors.resolved.description}`);
  } else {
    Logger.log(`🌐 ${cors.resolved.description}`);
  }

  // The MCP endpoint reads its own body (after authentication, with a larger limit).
  app.use(createMcpBodyMiddleware());
  // File PUTs first (any Content-Type), then Nest-equivalent JSON parsers for other routes.
  app.use(
    express.raw({
      type: shouldParseAgentFileRawBody,
      limit: '10mb',
    }),
  );
  // OpenAI-compatible routes: clients resend the whole conversation (larger limit on these routes only).
  app.use(OPENAI_COMPATIBLE_ROUTE_PATTERN, express.json({ limit: OPENAI_COMPATIBLE_MAX_BODY_SIZE }));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  await runPendingMigrationsIfRoleAllows(app, role, typeormConfig);

  if (shouldRunMigrations(role)) {
    const migrations = contributorMigrationsOf(registrations.registrations, AGENSTRA_CONTROLLER_APPLICATION);

    await runContributorMigrations(app.get(DataSource), migrations, new Logger('ContributorMigrations'));
  }

  // Non-HttpException errors become a generic 500 (logged with the correlation id); stack traces never reach clients.
  app.useGlobalFilters(new SafeExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const globalPrefix = 'api';
  const globalPrefixExcludes = [
    ...getBullBoardGlobalPrefixExcludes(),
    ...getOtelMetricsGlobalPrefixExcludes(),
    ...getMcpOAuthCallbackGlobalPrefixExcludes(),
  ];

  app.setGlobalPrefix(globalPrefix, globalPrefixExcludes.length > 0 ? { exclude: globalPrefixExcludes } : undefined);
  const port = parseInt(process.env.PORT || '3100', 10);

  await app.listen(port);
  Logger.log(`🚀 Application is running on: ${scheme}://localhost:${port}/${globalPrefix} (QUEUE_ROLE=${role})`);
  Logger.log(`🔌 Socket.IO WebSocket gateways are running on: ${scheme}://localhost:${port}/socket/*`);
  Logger.log(`🖥️  VNC WebSocket gateway is running on: ${httpsOptions ? 'wss' : 'ws'}://localhost:${port}/socket/vnc`);

  if (shouldEnableBullBoard(role)) {
    const { username } = readBullBoardAuthConfig();

    Logger.log(`📊 Bull Board: ${scheme}://localhost:${port}${readBullBoardPath()} (HTTP Basic, user ${username})`);
  }
}
