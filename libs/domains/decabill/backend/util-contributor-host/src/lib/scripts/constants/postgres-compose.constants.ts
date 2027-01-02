import { buildHealthyDependsOn } from '../compose-service.utils';

export const POSTGRES_COMPOSE_IMAGE = 'postgres:16-alpine';

export const POSTGRES_PGVECTOR_COMPOSE_IMAGE = 'pgvector/pgvector:pg16';

export const POSTGRES_COMPOSE_DEPENDS_ON = buildHealthyDependsOn('postgres');
