import { configureTrustProxy, createOriginAllowlistMiddleware } from '@forepath/identity/backend/util-auth/core';
import {
  CorrelationAwareConsoleLogger,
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
  isDevelopmentLikeEnvironment,
} from '@forepath/shared/backend/util-security';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import axios from 'axios';

import { AppModule } from './app/app.module';

/** Required configuration in every production-like run (anything but an explicit `NODE_ENV=development` / `test`). */
function assertProductionConfigOrExit(logger: Logger): void {
  if (isDevelopmentLikeEnvironment()) {
    return;
  }

  const required = [
    'CHATWOOT_BASE_URL',
    'CHATWOOT_API_ACCESS_TOKEN',
    'CHATWOOT_ACCOUNT_ID',
    'CHATWOOT_INBOX_ID',
    'CLOUDFLARE_TURNSTILE_SECRET_KEY',
    'CORS_ORIGIN',
  ];
  const missing = required.filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    logger.error(`Missing required production environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
}

export async function bootstrap(): Promise<void> {
  const appLogger = new CorrelationAwareConsoleLogger({ json: true, colors: false });

  Logger.overrideLogger(appLogger);
  registerAxiosCorrelationIdPropagation(axios);

  const otelConfig = resolveOtelRuntimeConfig(process.env, 'forepath-communication');

  logOtelStartupStatus(appLogger, otelConfig);

  if (isOtelEffectivelyEnabled(otelConfig)) {
    startOtelSdk(otelConfig);
    process.on('SIGTERM', () => {
      void shutdownOtelSdk();
    });
  }

  assertProductionConfigOrExit(new Logger('ProductionConfig'));

  const app = await NestFactory.create(AppModule, { logger: appLogger });
  const httpLogger = new Logger('HTTP');
  const cors = buildApiCorsOptions({
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'X-Request-Id'],
    exposedHeaders: ['Content-Range', 'X-Content-Range', 'X-Correlation-Id'],
  });

  app.enableCors(cors.options);

  if (cors.resolved.mode === 'disabled') {
    Logger.warn(cors.resolved.description);
  } else {
    Logger.log(cors.resolved.description);
  }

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

  // Non-HttpException errors become a generic 500 (logged with the correlation id); stack traces never reach clients.
  app.useGlobalFilters(new SafeExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const otelExcludes = getOtelMetricsGlobalPrefixExcludes();

  app.setGlobalPrefix('api', otelExcludes.length > 0 ? { exclude: otelExcludes } : undefined);

  const port = parseInt(process.env.PORT || '3300', 10);

  await app.listen(port);
  Logger.log(`Communication API is running on: http://localhost:${port}/api`);
}
