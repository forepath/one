/** Who and what the specs of the store work with. */

import { webGatewayProject } from '@forepath/decabill/shared/util-app-store';

export const USER = 'user-1';
export const SWARM = '00000000-0000-4000-8000-00000000000a';
export const REPOSITORY = '00000000-0000-4000-8000-00000000000b';
export const customer = { userId: USER, actorUserId: USER };

/** A compose project on a server. */
export interface ServerProject {
  composeYaml: string;
  owner: string;
  state: string;
  deploys: number;
  foreign?: boolean;
}

export interface Server {
  item: {
    id: string;
    subscriptionId: string;
    hostname: string;
    dnsZoneId: null;
    displayName: string | null;
    provisioningStatus: string;
    providerReference: string | null;
    suspendedAt: Date | null;
    serverInfoSnapshot: { publicIp: string };
    configSnapshot: { osImage: string };
    subscription: { id: string; userId: string; status: string; number: string };
  };
  modules: string[];
  reachable: boolean;
  projects: Map<string, ServerProject>;
}

/** Everything that is saved and may be waited for. */
export const OPEN_STATUSES = ['queued', 'waiting', 'running'];

/** The gateway of an installation on a server. */
export const gatewayOf = (server: Server, installationId = ''): ServerProject | undefined =>
  installationId ? server.projects.get(webGatewayProject(installationId)) : undefined;
