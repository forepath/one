import { buildHealthyDependsOn } from '../compose-service.utils';

export const VALKEY_COMPOSE_IMAGE =
  'docker.io/valkey/valkey:9.0.6-alpine@sha256:187679e3bd4036959631e3f03983ab2ba503ab21e6fd0454d508e909db2ee989';

export const VALKEY_COMPOSE_DEPENDS_ON = buildHealthyDependsOn('valkey');
