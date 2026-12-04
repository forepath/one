import { ContributorMigrationService, loadContributorNestModulesFromEnv } from '@forepath/decabill/backend';
import { configureTrustProxy, createOriginAllowlistMiddleware, getMtlsHttpsOptions } from '@forepath/identity/backend';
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
import {
  CorrelationAwareConsoleLogger,
  createCorrelationIdMiddleware,
  createTenantIdMiddleware,
  registerAxiosCorrelationIdPropagation,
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
import { assertProductionWebhookEscapeHatchesDisabled } from '@forepath/shared/backend/util-webhook';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import axios from 'axios';
import * as express from 'express';

import { AppModule } from './app/app.module';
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

  await preloadBillingSettingsOverrides();

  const role = getQueueRole();

  assertBullBoardAuthConfigured(appLogger);

  const runHttp = shouldRunApiHttp(role) || shouldEnableBullBoard(role);
  const extra = await loadContributorNestModulesFromEnv();
  const appModule = AppModule.register(extra);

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

  app.use('/api/webhooks/payments/stripe', express.raw({ type: 'application/json' }), (req, _res, next) => {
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

  const isProduction = process.env.NODE_ENV === 'production';
  const corsOrigin = process.env.CORS_ORIGIN;
  let origin: string | string[];

  if (corsOrigin) {
    origin = corsOrigin.split(',').map((value) => value.trim());
  } else if (isProduction) {
    origin = [];
    Logger.warn('⚠️  CORS_ORIGIN not set in production - CORS is disabled. Set CORS_ORIGIN to allow specific origins.');
  } else {
    origin = '*';
  }

  app.enableCors({
    origin,
    credentials: origin !== '*' && Array.isArray(origin) && origin.length > 0,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'X-Request-Id', 'X-Tenant'],
    exposedHeaders: ['Content-Range', 'X-Content-Range', 'X-Correlation-Id'],
  });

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
