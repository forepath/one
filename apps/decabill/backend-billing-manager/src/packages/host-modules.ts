import * as billingAccess from '@forepath/decabill/backend/util-billing-access';
import * as contributorHost from '@forepath/decabill/backend/util-contributor-host';
import * as tenantQuery from '@forepath/decabill/backend/util-tenant-query';
import * as appStore from '@forepath/decabill/shared/util-app-store';
import * as nodeAgentProtocol from '@forepath/decabill/shared/util-node-agent-protocol';
import * as access from '@forepath/shared/backend/util-access';
import * as cloudProviders from '@forepath/shared/backend/util-cloud-providers';
import * as containerRuntime from '@forepath/shared/backend/util-container-runtime';
import * as contributors from '@forepath/shared/backend/util-contributors';
import * as database from '@forepath/shared/backend/util-database';
import * as hostnames from '@forepath/shared/backend/util-hostnames';
import * as httpContext from '@forepath/shared/backend/util-http-context';
import * as queue from '@forepath/shared/backend/util-queue';
import * as security from '@forepath/shared/backend/util-security';
import * as settings from '@forepath/shared/backend/util-settings-overrides';
import * as tcpPort from '@forepath/shared/backend/util-tcp-port';
import * as webhook from '@forepath/shared/backend/util-webhook';
import * as contract from '@forepath/shared/shared/util-contributor-contract';
import * as currency from '@forepath/shared/shared/util-currency';
import * as networkAddress from '@forepath/shared/shared/util-network-address';

/**
 * Libraries that contributor packages use from the application instead of bringing a copy. Every contributor that is
 * built in only uses these, too.
 */
export const HOST_MODULES: Readonly<Record<string, object>> = {
  '@forepath/decabill/backend/util-billing-access': billingAccess,
  '@forepath/decabill/backend/util-contributor-host': contributorHost,
  '@forepath/decabill/backend/util-tenant-query': tenantQuery,
  '@forepath/decabill/shared/util-app-store': appStore,
  '@forepath/decabill/shared/util-node-agent-protocol': nodeAgentProtocol,
  '@forepath/shared/backend/util-access': access,
  '@forepath/shared/backend/util-cloud-providers': cloudProviders,
  '@forepath/shared/backend/util-container-runtime': containerRuntime,
  '@forepath/shared/backend/util-contributors': contributors,
  '@forepath/shared/backend/util-database': database,
  '@forepath/shared/backend/util-hostnames': hostnames,
  '@forepath/shared/backend/util-http-context': httpContext,
  '@forepath/shared/backend/util-queue': queue,
  '@forepath/shared/backend/util-security': security,
  '@forepath/shared/backend/util-settings-overrides': settings,
  '@forepath/shared/backend/util-tcp-port': tcpPort,
  '@forepath/shared/backend/util-webhook': webhook,
  '@forepath/shared/shared/util-contributor-contract': contract,
  '@forepath/shared/shared/util-currency': currency,
  '@forepath/shared/shared/util-network-address': networkAddress,
};
