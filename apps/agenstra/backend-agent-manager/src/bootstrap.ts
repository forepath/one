import {
  AGENSTRA_MANAGER_APPLICATION,
  WORKSPACE_CONFIGURATION_ENV_BY_SETTING,
  WorkspaceConfigurationOverrideEntity,
  type WorkspaceConfigurationSettingKey,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { configureTrustProxy, createOriginAllowlistMiddleware, getMtlsHttpsOptions } from '@forepath/identity/backend';
import { assertProductionEncryptionKeyOrExit } from '@forepath/shared/backend';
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
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import axios from 'axios';
import * as express from 'express';
import { DataSource } from 'typeorm';

import { AppModule } from './app/app.module';
import { loadPackages } from './packages/load-packages';
import { createRegistrations } from './registrations';
import { typeormConfig, typeormConfigForConfigurationOverrides } from './typeorm.config';

/**
 * Agent file PUT always carries raw bytes. Match by route, not Content-Type —
 * browsers send many MIME types (text/markdown, audio/mpeg, …) and an allowlist
 * silently drops the body for anything unlisted.
 */
function shouldParseAgentFileRawBody(req: express.Request): boolean {
  if (req.method !== 'PUT') {
    return false;
  }

  // /api/agents/:agentId/files/... and /api/agents/:agentId/system-files/...
  return /\/api\/agents\/[^/]+\/(?:system-)?files\//.test(req.path);
}

async function preloadWorkspaceConfigurationOverrides(): Promise<void> {
  const preloadDataSource = new DataSource(typeormConfigForConfigurationOverrides);

  try {
    await preloadDataSource.initialize();

    if (!typeormConfig.synchronize && typeormConfig.migrations?.length) {
      Logger.log('🔄 Running pending config migrations...', 'WorkspaceConfigurationOverridesBootstrap');
      await preloadDataSource.runMigrations();
      Logger.log('✅ Config migrations completed successfully', 'WorkspaceConfigurationOverridesBootstrap');
    } else if (typeormConfig.synchronize) {
      Logger.log(
        'ℹ️  Schema synchronization enabled - config migrations skipped',
        'WorkspaceConfigurationOverridesBootstrap',
      );
    }

    Logger.log('🔄 Loading config overrides...', 'WorkspaceConfigurationOverridesBootstrap');

    const overrides = await preloadDataSource.getRepository(WorkspaceConfigurationOverrideEntity).find();

    for (const override of overrides) {
      const settingKey = override.settingKey as WorkspaceConfigurationSettingKey;
      const envVarName = WORKSPACE_CONFIGURATION_ENV_BY_SETTING[settingKey];

      if (!envVarName) {
        continue;
      }

      process.env[envVarName] = override.value;
    }

    Logger.log(`✅ Loaded ${overrides.length} config override(s)`, 'WorkspaceConfigurationOverridesBootstrap');
  } finally {
    if (preloadDataSource.isInitialized) {
      await preloadDataSource.destroy();
    }
  }
}

export async function bootstrap(): Promise<void> {
  const appLogger = new CorrelationAwareConsoleLogger({ json: true, colors: false });

  Logger.overrideLogger(appLogger);
  registerAxiosCorrelationIdPropagation(axios);

  const otelConfig = resolveOtelRuntimeConfig(process.env, 'agenstra-agent-manager');

  logOtelStartupStatus(appLogger, otelConfig);

  if (isOtelEffectivelyEnabled(otelConfig)) {
    startOtelSdk(otelConfig);
    process.on('SIGTERM', () => {
      void shutdownOtelSdk();
    });
  }

  assertProductionEncryptionKeyOrExit(new Logger('EncryptionKey'));

  await preloadWorkspaceConfigurationOverrides();

  const { packages, external } = await loadPackages();

  // There is no page for packages here, so the log is the only place that names those that are left out.
  reportPackages(packages, new Logger('Packages'));

  const registrations = createRegistrations(external);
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
  app.use(createApiSecurityHeadersMiddleware());
  // Opt-in (TRUST_PROXY): real client addresses for rate limits behind a reverse proxy.
  configureTrustProxy(app.getHttpAdapter().getInstance());
  app.use(createOriginAllowlistMiddleware(new Logger('OriginAllowlist')));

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
    ],
    exposedHeaders: [
      'Accept-Ranges',
      'Content-Range',
      'Content-Length',
      'X-Content-Range',
      'X-File-Type',
      'Content-Disposition',
      'X-Correlation-Id',
    ],
  });

  app.enableCors(cors.options);

  // File PUTs first (any Content-Type), then Nest-equivalent JSON parsers for other routes.
  app.use(
    express.raw({
      type: shouldParseAgentFileRawBody,
      limit: '10mb',
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  if (cors.resolved.mode === 'disabled') {
    Logger.warn(`⚠️  ${cors.resolved.description}`);
  } else {
    Logger.log(`🌐 ${cors.resolved.description}`);
  }

  app.useWebSocketAdapter(new CorrelationAwareSocketIoAdapter(app));
  // Non-HttpException errors become a generic 500 (logged with the correlation id); stack traces never reach clients.
  app.useGlobalFilters(new SafeExceptionFilter());

  if (!typeormConfig.synchronize && typeormConfig.migrations?.length) {
    const dataSource = app.get(DataSource);

    try {
      Logger.log('🔄 Running pending migrations...');
      await dataSource.runMigrations();
      Logger.log('✅ Migrations completed successfully');
    } catch (error) {
      Logger.error('❌ Failed to run migrations:', error);
      throw error;
    }
  } else if (typeormConfig.synchronize) {
    Logger.log('ℹ️  Schema synchronization enabled - migrations skipped');
  }

  await runContributorMigrations(
    app.get(DataSource),
    contributorMigrationsOf(registrations.registrations, AGENSTRA_MANAGER_APPLICATION),
    new Logger('ContributorMigrations'),
  );

  const globalPrefix = 'api';
  const otelExcludes = getOtelMetricsGlobalPrefixExcludes();

  app.setGlobalPrefix(globalPrefix, otelExcludes.length > 0 ? { exclude: otelExcludes } : undefined);
  const port = parseInt(process.env.PORT || '3000', 10);

  await app.listen(port);
  Logger.log(`🚀 Application is running on: ${scheme}://localhost:${port}/${globalPrefix}`);
  Logger.log(`🔌 Socket.IO WebSocket gateway is running on: ${scheme}://localhost:${port}/socket/agents`);
  Logger.log(`🖥️  VNC WebSocket gateway is running on: ${httpsOptions ? 'wss' : 'ws'}://localhost:${port}/socket/vnc`);
}
