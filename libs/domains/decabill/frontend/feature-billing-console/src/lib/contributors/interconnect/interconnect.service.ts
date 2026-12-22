import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { map, Observable, throwError } from 'rxjs';

import type {
  InterconnectBgpPeer,
  InterconnectChange,
  InterconnectExternalConfig,
  InterconnectExternalMemberResult,
  InterconnectJoinableService,
  InterconnectLink,
  InterconnectMember,
  InterconnectMutation,
  InterconnectNetworkDetail,
  InterconnectNetworkList,
  InterconnectNetworkSection,
  InterconnectPeering,
  InterconnectPeeringInvitation,
  InterconnectPolicy,
  InterconnectRouting,
  InterconnectServiceOverview,
  InterconnectSubnet,
  InterconnectSubnetCandidate,
  InterconnectLinkEndpointCandidates,
} from './interconnect.types';

/** Query of the admin network list (across customers). */
export interface InterconnectAdminNetworkQuery {
  userId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

/** Result of a write: the response body of the endpoint (null for 204). */
export type InterconnectMutationResult =
  | InterconnectNetworkDetail
  | InterconnectMember
  | InterconnectExternalMemberResult
  | InterconnectLink
  | InterconnectSubnet
  | InterconnectPolicy
  | InterconnectRouting
  | InterconnectBgpPeer
  | InterconnectPeering
  | InterconnectPeeringInvitation
  | InterconnectServiceOverview
  | { queued: boolean }
  | null;

/** Section responses of the network detail tabs. */
export interface InterconnectSectionData {
  policy: InterconnectPolicy;
  routing: InterconnectRouting;
  peerings: InterconnectPeering[];
  history: InterconnectChange[];
}

@Injectable({
  providedIn: 'root',
})
export class InterconnectService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get api(): string {
    return this.environment.billing.urls.restApi;
  }

  /** Base of the network endpoints (customer or admin). */
  private networksBase(adminMode: boolean): string {
    return adminMode
      ? `${this.api}/admin/billing/contributor/addon/interconnect`
      : `${this.api}/contributor/addon/interconnect`;
  }

  /** Base of the per-service endpoints (the "Interconnect" tab). */
  private serviceBase(subscriptionId: string, itemId: string, adminMode: boolean): string {
    const path = `subscriptions/${encodeURIComponent(subscriptionId)}/items/${encodeURIComponent(itemId)}/interconnect`;

    return adminMode ? `${this.api}/admin/billing/${path}` : `${this.api}/${path}`;
  }

  private network(adminMode: boolean, networkId: string): string {
    return `${this.networksBase(adminMode)}/networks/${encodeURIComponent(networkId)}`;
  }

  listNetworks(adminMode = false, query: InterconnectAdminNetworkQuery = {}): Observable<InterconnectNetworkList> {
    let params = new HttpParams();

    if (adminMode) {
      if (query.userId) params = params.set('userId', query.userId);

      if (query.search?.trim()) params = params.set('search', query.search.trim());

      if (query.limit !== undefined) params = params.set('limit', String(query.limit));

      if (query.offset !== undefined) params = params.set('offset', String(query.offset));
    }

    return this.http.get<InterconnectNetworkList>(`${this.networksBase(adminMode)}/networks`, { params });
  }

  getNetwork(networkId: string, adminMode = false): Observable<InterconnectNetworkDetail> {
    return this.http.get<InterconnectNetworkDetail>(this.network(adminMode, networkId));
  }

  getSection<K extends InterconnectNetworkSection>(
    networkId: string,
    section: K,
    adminMode = false,
  ): Observable<InterconnectSectionData[K]> {
    return this.http.get<InterconnectSectionData[K]>(`${this.network(adminMode, networkId)}/${section}`);
  }

  getSubnetCandidates(
    networkId: string,
    memberId: string,
    adminMode = false,
  ): Observable<InterconnectSubnetCandidate[]> {
    return this.http.get<InterconnectSubnetCandidate[]>(
      `${this.network(adminMode, networkId)}/members/${encodeURIComponent(memberId)}/subnet-candidates`,
    );
  }

  /** Underlay addresses each end of a link can be pinned to (cached host state). */
  getLinkEndpointCandidates(
    networkId: string,
    linkId: string,
    adminMode = false,
  ): Observable<InterconnectLinkEndpointCandidates> {
    return this.http.get<InterconnectLinkEndpointCandidates>(
      `${this.network(adminMode, networkId)}/links/${encodeURIComponent(linkId)}/endpoint-candidates`,
    );
  }

  /** Configuration template of an external member (without a private key). */
  getExternalConfig(networkId: string, memberId: string, adminMode = false): Observable<InterconnectExternalConfig> {
    return this.http.get<InterconnectExternalConfig>(
      `${this.network(adminMode, networkId)}/external-members/${encodeURIComponent(memberId)}/config`,
    );
  }

  getServiceOverview(
    subscriptionId: string,
    itemId: string,
    adminMode = false,
  ): Observable<InterconnectServiceOverview> {
    return this.http.get<InterconnectServiceOverview>(this.serviceBase(subscriptionId, itemId, adminMode));
  }

  /**
   * Services that can join a network, with their memberships (one request). Customers: their own; admins: those of
   * the network owner `userId`.
   */
  listJoinableServices(adminMode = false, userId?: string): Observable<InterconnectJoinableService[]> {
    const params = adminMode && userId ? new HttpParams().set('userId', userId) : undefined;

    return this.http
      .get<Omit<InterconnectJoinableService, 'label'>[]>(`${this.networksBase(adminMode)}/services`, {
        ...(params ? { params } : {}),
      })
      .pipe(map((services) => services.map((service) => ({ ...service, label: joinableLabel(service) }))));
  }

  mutate(
    mutation: InterconnectMutation,
    adminMode = false,
    service?: { subscriptionId: string; itemId: string } | null,
  ): Observable<InterconnectMutationResult> {
    const base = this.networksBase(adminMode);
    const id = (value: string) => encodeURIComponent(value);

    switch (mutation.type) {
      case 'createNetwork':
        return this.http.post<InterconnectNetworkDetail>(`${base}/networks`, mutation.input);
      case 'updateNetwork':
        return this.http.patch<InterconnectNetworkDetail>(this.network(adminMode, mutation.networkId), mutation.input);
      case 'deleteNetwork':
        return this.http.delete<null>(this.network(adminMode, mutation.networkId));
      case 'addServerMember':
        return this.http.post<InterconnectMember>(`${this.network(adminMode, mutation.networkId)}/members/servers`, {
          subscriptionId: mutation.subscriptionId,
          itemId: mutation.itemId,
          ...(mutation.name ? { name: mutation.name } : {}),
          ...(mutation.role ? { role: mutation.role } : {}),
        });
      case 'addExternalMember':
        return this.http.post<InterconnectExternalMemberResult>(
          `${this.network(adminMode, mutation.networkId)}/members/external`,
          mutation.input,
        );
      case 'updateMember':
        return this.http.patch<InterconnectMember>(
          `${this.network(adminMode, mutation.networkId)}/members/${id(mutation.memberId)}`,
          {
            ...(mutation.name !== undefined ? { name: mutation.name } : {}),
            ...(mutation.role !== undefined ? { role: mutation.role } : {}),
          },
        );
      case 'removeMember':
        return this.http.delete<null>(
          `${this.network(adminMode, mutation.networkId)}/members/${id(mutation.memberId)}`,
        );
      case 'updateLink':
        return this.http.patch<InterconnectLink>(
          `${this.network(adminMode, mutation.networkId)}/links/${id(mutation.linkId)}`,
          {
            ...(mutation.transport !== undefined ? { transport: mutation.transport } : {}),
            ...(mutation.underlay !== undefined ? { underlay: mutation.underlay } : {}),
            ...(mutation.pskEnabled !== undefined ? { pskEnabled: mutation.pskEnabled } : {}),
            ...(mutation.endpointA !== undefined ? { endpointA: mutation.endpointA } : {}),
            ...(mutation.endpointB !== undefined ? { endpointB: mutation.endpointB } : {}),
          },
        );
      case 'rotatePsk':
        return this.http.post<InterconnectLink>(
          `${this.network(adminMode, mutation.networkId)}/links/${id(mutation.linkId)}/psk/rotate`,
          mutation.presharedKey ? { presharedKey: mutation.presharedKey } : {},
        );
      case 'addSubnet':
        return this.http.post<InterconnectSubnet>(`${this.network(adminMode, mutation.networkId)}/subnets`, {
          memberId: mutation.memberId,
          cidr: mutation.cidr,
          ...(mutation.metric !== undefined ? { metric: mutation.metric } : {}),
          ...(mutation.source ? { source: mutation.source } : {}),
        });
      case 'updateSubnet':
        return this.http.patch<InterconnectSubnet>(
          `${this.network(adminMode, mutation.networkId)}/subnets/${id(mutation.subnetId)}`,
          { metric: mutation.metric },
        );
      case 'removeSubnet':
        return this.http.delete<null>(
          `${this.network(adminMode, mutation.networkId)}/subnets/${id(mutation.subnetId)}`,
        );
      case 'replacePolicy':
        return this.http.put<InterconnectPolicy>(`${this.network(adminMode, mutation.networkId)}/policy`, {
          ...(mutation.defaultPolicy ? { defaultPolicy: mutation.defaultPolicy } : {}),
          rules: mutation.rules,
        });
      case 'updateRouting':
        return this.http.put<InterconnectRouting>(`${this.network(adminMode, mutation.networkId)}/routing`, {
          ...(mutation.mode !== undefined ? { mode: mutation.mode } : {}),
          ...(mutation.ospfArea !== undefined ? { ospfArea: mutation.ospfArea } : {}),
          ...(mutation.bfd !== undefined ? { bfd: mutation.bfd } : {}),
        });
      case 'addBgpPeer':
        return this.http.post<InterconnectBgpPeer>(
          `${this.network(adminMode, mutation.networkId)}/routing/bgp-peers`,
          mutation.input,
        );
      case 'updateBgpPeer':
        return this.http.patch<InterconnectBgpPeer>(
          `${this.network(adminMode, mutation.networkId)}/routing/bgp-peers/${id(mutation.peerId)}`,
          {
            ...(mutation.bfd !== undefined ? { bfd: mutation.bfd } : {}),
            ...(mutation.description !== undefined ? { description: mutation.description } : {}),
            ...(mutation.password !== undefined ? { password: mutation.password } : {}),
          },
        );
      case 'removeBgpPeer':
        return this.http.delete<null>(
          `${this.network(adminMode, mutation.networkId)}/routing/bgp-peers/${id(mutation.peerId)}`,
        );
      case 'createPeering':
        return this.http.post<InterconnectPeeringInvitation>(
          `${this.network(adminMode, mutation.networkId)}/peerings`,
          {
            gatewayMemberId: mutation.gatewayMemberId,
            prefixes: mutation.prefixes,
          },
        );
      case 'acceptPeering':
        // Customers only (an administrator cannot accept on behalf of a customer).
        return this.http.post<InterconnectPeering>(`${this.networksBase(false)}/peerings/accept`, {
          token: mutation.token,
          networkId: mutation.networkId,
          gatewayMemberId: mutation.gatewayMemberId,
          prefixes: mutation.prefixes,
        });
      case 'updatePeering':
        return this.http.put<InterconnectPeering>(
          `${this.network(adminMode, mutation.networkId)}/peerings/${id(mutation.peeringId)}`,
          { prefixes: mutation.prefixes },
        );
      case 'confirmPeeringPrefixes':
      case 'rejectPeeringPrefixes':
        return this.http.post<InterconnectPeering>(
          `${this.network(adminMode, mutation.networkId)}/peerings/${id(mutation.peeringId)}/${
            mutation.type === 'confirmPeeringPrefixes' ? 'confirm-prefixes' : 'reject-prefixes'
          }`,
          {},
        );
      case 'revokePeering':
        return this.http.delete<null>(
          `${this.network(adminMode, mutation.networkId)}/peerings/${id(mutation.peeringId)}`,
        );
      case 'serviceRefresh':

      case 'serviceRetry': {
        if (!service) return throwError(() => new Error('No service selected'));

        const path = `${this.serviceBase(service.subscriptionId, service.itemId, adminMode)}/${
          mutation.type === 'serviceRefresh' ? 'refresh' : 'retry'
        }`;

        return mutation.type === 'serviceRefresh'
          ? this.http.post<InterconnectServiceOverview>(path, {})
          : this.http.post<{ queued: boolean }>(path, {});
      }
    }
  }
}

function joinableLabel(service: Omit<InterconnectJoinableService, 'label'>): string {
  const name = service.name?.trim() || service.hostname?.trim() || service.planName || '';
  const host = service.hostname?.trim();
  const display = host && name && host !== name ? `${name}, ${host}` : name;
  const number = service.subscriptionNumber ?? '';

  return number && display ? `${display} (${number})` : display || number;
}
