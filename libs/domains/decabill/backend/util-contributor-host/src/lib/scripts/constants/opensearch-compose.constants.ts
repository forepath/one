import { buildHealthyDependsOn } from '../compose-service.utils';

/**
 * Shared OpenSearch compose fragments for provisioned Decabill and Agenstra Controller stacks.
 * Keep the node on the compose network only (no host port publish) so search is not internet-facing.
 */
export const OPENSEARCH_COMPOSE_IMAGE = 'opensearchproject/opensearch:2.19.1';

export const OPENSEARCH_COMPOSE_DEPENDS_ON = buildHealthyDependsOn('opensearch');
