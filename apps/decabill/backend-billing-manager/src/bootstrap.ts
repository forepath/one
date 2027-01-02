import {
  applyLegacyEnvAliases,
  ContributorMigrationService,
  loadContributorNestModulesFromEnv,
} from '@forepath/decabill/backend';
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
import {
  CorrelationAwareConsoleLogger,
  createCorrelationIdMiddleware,
  createTenantIdMiddleware,
  registerAxiosCorrelationIdPropagation,
  SafeExceptionFilter,
  TenantAwareSocketIoAdapter,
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

import { AppModule } from './app/app.module';
import { loadPackages } from './packages/load-packages';
import { createRegistrations } from './registrations';
import { preloadBillingSettingsOverrides } from './settings-overrides.preload';
import { typeormConfig } from './typeorm.config';

export async function bootstrap(): Promise<void> {
  const appLogger = new CorrelationAwareConsoleLogger({ json: true, colors: false });

  Logger.overrideLogger(appLogger);
  registerAxiosCorrelationIdPropagation(axios);

  const otelConfig = resolveOtelRuntimeConfig(process.env, 'decabill-billing-manager');

  logOtelStartupStatus(appLogger, otelConfig);

  if (isOtelEffectivelyEnabled(otelConfig)) {
    startOtelSdk(otelConfig);
    process.on('SIGTERM', () => {
      void shutdownOtelSdk();
    });
  }

  assertProductionEncryptionKeyOrExit(new Logger('EncryptionKey'));
  assertProductionWebhookEscapeHatchesDisabled(new Logger('WebhookSafety'));

  // "Cloud-Init configs" became "Scripts": legacy variable names still apply (before overrides and plugins load).
  for (const legacyKey of applyLegacyEnvAliases(process.env)) {
    appLogger.warn(`Environment variable ${legacyKey} is deprecated; use its Script equivalent instead`, 'LegacyEnv');
  }

  await preloadBillingSettingsOverrides(createRegistrations());

  const installed = await loadPackages();

  reportPackages(installed.packages, new Logger('Packages'));

  const registrations = createRegistrations(installed);

  if (installed.external.length > 0) await preloadBillingSettingsOverrides(registrations);

  for (const [key, document] of registrations.openapi) registerMcpOpenApiDocument(key, document);

  const role = getQueueRole();

  assertBullBoardAuthConfigured(appLogger);

  const runHttp = shouldRunApiHttp(role) || shouldEnableBullBoard(role);
  const extra = await loadContributorNestModulesFromEnv();
  const appModule = AppModule.register(extra, registrations);

  if (!runHttp) {
    const context = await NestFactory.createApplicationContext(appModule, { logger: appLogger });

    Logger.log(`Billing queue process started (QUEUE_ROLE=${role})`);
    await context.init();

    return;
  }

  // Opt-in native TLS listener requesting client certificates (AUTHENTICATION_METHOD=mtls + MTLS_SERVER_CERT/KEY).
  const httpsOptions = getMtlsHttpsOptions();
  const app = await NestFactory.create(appModule, { logger: appLogger, rawBody: true, httpsOptions });
  const scheme = httpsOptions ? 'https' : 'http';
  const httpLogger = new Logger('HTTP');

  // The signature of a payment provider covers the raw body.
  app.use('/api/webhooks/payments', express.raw({ type: () => true }), (req, _res, next) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = req.body as Buffer;
    next();
  });

  // Collection provider webhooks (plugins): the signature covers the raw body.
  app.use('/api/webhooks/collection', express.raw({ type: () => true, limit: '256kb' }), (req, _res, next) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = req.body as Buffer;
    next();
  });
  // Postal provider webhooks (Pingen posts application/vnd.api+json): the signature covers the raw body.
  app.use('/api/webhooks/postal', express.raw({ type: () => true, limit: '256kb' }), (req, _res, next) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = req.body as Buffer;
    next();
  });

  // The MCP endpoint reads its own body (after authentication, with a larger limit).
  app.use(createMcpBodyMiddleware());

  // Document signing: signature / initials images travel as PNG data URLs (up to 512 KiB each); only the sign routes
  // get a larger JSON limit than the default. The parser is wrapped in a differently named function: Nest skips its own
  // (global) JSON parser when a middleware named `jsonParser` is already registered.
  const signingJsonParser = express.json({ limit: '1600kb' });

  app.use(
    /^\/api\/(?:(?:admin\/billing\/)?documents\/[^/]+\/signing|public\/documents\/sign\/[^/]+)\/sign$/,
    function documentSigningLargeJsonBody(req: express.Request, res: express.Response, next: express.NextFunction) {
      signingJsonParser(req, res, next);
    },
  );

  disableExpressFingerprinting(app.getHttpAdapter().getInstance());
  app.use(
    createApiSecurityHeadersMiddleware({
      htmlPathPrefixes: shouldEnableBullBoard(role) ? [readBullBoardPath()] : [],
    }),
  );

  const cors = buildApiCorsOptions({
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'X-Request-Id', 'X-Tenant'],
    exposedHeaders: ['Content-Range', 'X-Content-Range', 'X-Correlation-Id'],
  });

  app.enableCors(cors.options);

  if (cors.resolved.mode === 'disabled') {
    Logger.warn(`⚠️  ${cors.resolved.description}`);
  } else {
    Logger.log(`🌐 ${cors.resolved.description}`);
  }

  app.use(
    createCorrelationIdMiddleware({
      log: (message: string) => httpLogger.log(message),
    }),
  );
  app.use(createTenantIdMiddleware());
  // Opt-in (TRUST_PROXY): real client addresses for rate limits behind a reverse proxy.
  configureTrustProxy(app.getHttpAdapter().getInstance());
  app.use(createOriginAllowlistMiddleware(new Logger('OriginAllowlist')));
  app.useWebSocketAdapter(new TenantAwareSocketIoAdapter(app));

  await runPendingMigrationsIfRoleAllows(app, role, typeormConfig);

  if (shouldRunMigrations(role)) {
    await app.get(ContributorMigrationService).runPending();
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
  const globalPrefixExcludes = [...getBullBoardGlobalPrefixExcludes(), ...getOtelMetricsGlobalPrefixExcludes()];

  app.setGlobalPrefix(globalPrefix, globalPrefixExcludes.length > 0 ? { exclude: globalPrefixExcludes } : undefined);
  const port = parseInt(process.env.PORT || '3200', 10);

  await app.listen(port);
  Logger.log(`🚀 Application is running on: ${scheme}://localhost:${port}/${globalPrefix} (QUEUE_ROLE=${role})`);
  Logger.log(`🔌 Socket.IO WebSocket gateways are running on: ${scheme}://localhost:${port}/socket/*`);

  if (shouldEnableBullBoard(role)) {
    const { username } = readBullBoardAuthConfig();

    Logger.log(`📊 Bull Board: ${scheme}://localhost:${port}${readBullBoardPath()} (HTTP Basic, user ${username})`);
  }
}
