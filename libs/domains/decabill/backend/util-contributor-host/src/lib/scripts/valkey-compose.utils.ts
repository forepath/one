/**
 * Shared Valkey compose fragments for provisioned Decabill and Agenstra Controller stacks.
 * Valkey is the open-source, Redis-compatible drop-in used for BullMQ queues and caching; backends
 * read the `VALKEY_*` environment variables (legacy `REDIS_*` names remain supported). `CACHE_CLIENT: glide`
 * selects Valkey GLIDE for every Valkey connection (BullMQ queues, caches, update state).
 * Keep Valkey on the compose network only (no host port publish); AOF is enabled for BullMQ durability.
 */
import { VALKEY_COMPOSE_IMAGE } from './constants/valkey-compose.constants';
import { buildHealthyDependsOn, type ScriptComposeServiceParams } from './compose-service.utils';

export function buildValkeyBackendEnvLines(keyPrefix: string): string[] {
  return [
    'VALKEY_HOST: valkey',
    'VALKEY_PORT: 6379',
    'VALKEY_PASSWORD: ',
    'VALKEY_DB: 0',
    `VALKEY_KEY_PREFIX: ${keyPrefix}`,
    'CACHE_CLIENT: glide',
  ];
}

export function buildValkeyComposeService(params: ScriptComposeServiceParams): string {
  return `  valkey:
    image: ${VALKEY_COMPOSE_IMAGE}
    container_name: ${params.containerName}
    command: ['valkey-server', '--appendonly', 'yes']
    volumes:
      - valkey_data:/data
    healthcheck:
      test: ['CMD', 'valkey-cli', 'ping']
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - ${params.network}
    restart: unless-stopped`;
}
