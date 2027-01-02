import * as agenstraContributorHost from '@forepath/agenstra/backend/util-contributor-host';
import * as opencodeConfig from '@forepath/agenstra/shared/util-opencode-config';
import * as opencodeMcpServers from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import * as opencodeProviders from '@forepath/agenstra/shared/util-opencode-providers';
import * as access from '@forepath/shared/backend/util-access';
import * as cloudProviders from '@forepath/shared/backend/util-cloud-providers';
import * as contributors from '@forepath/shared/backend/util-contributors';
import * as database from '@forepath/shared/backend/util-database';
import * as queue from '@forepath/shared/backend/util-queue';
import * as security from '@forepath/shared/backend/util-security';
import * as settings from '@forepath/shared/backend/util-settings-overrides';
import * as tcpPort from '@forepath/shared/backend/util-tcp-port';
import * as contract from '@forepath/shared/shared/util-contributor-contract';
import * as crypto from '@shared/backend/util-crypto';

/**
 * Libraries that contributor packages use from the application instead of bringing a copy. Every contributor that is
 * built in only uses these, too.
 */
export const HOST_MODULES: Readonly<Record<string, object>> = {
  '@forepath/agenstra/backend/util-contributor-host': agenstraContributorHost,
  '@forepath/agenstra/shared/util-opencode-config': opencodeConfig,
  '@forepath/agenstra/shared/util-opencode-mcp-servers': opencodeMcpServers,
  '@forepath/agenstra/shared/util-opencode-providers': opencodeProviders,
  '@forepath/shared/backend/util-access': access,
  '@forepath/shared/backend/util-cloud-providers': cloudProviders,
  '@forepath/shared/backend/util-contributors': contributors,
  '@forepath/shared/backend/util-database': database,
  '@forepath/shared/backend/util-queue': queue,
  '@forepath/shared/backend/util-security': security,
  '@forepath/shared/backend/util-settings-overrides': settings,
  '@forepath/shared/backend/util-tcp-port': tcpPort,
  '@forepath/shared/shared/util-contributor-contract': contract,
  '@shared/backend/util-crypto': crypto,
};
