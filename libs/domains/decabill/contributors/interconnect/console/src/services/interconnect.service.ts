import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { map, type Observable, throwError } from 'rxjs';

import type { InterconnectLookupRequest, InterconnectLookupResult } from '../types/interconnect-lookups.types';
import type { InterconnectMutation, InterconnectMutationResult } from '../types/interconnect-mutations.types';
import type { InterconnectAdminNetworkQuery, InterconnectSectionData } from '../types/interconnect-state.types';
import type {
  InterconnectBgpPeer,
  InterconnectExternalConfig,
  InterconnectExternalMemberResult,
  InterconnectJoinableService,
  InterconnectLink,
  InterconnectLinkEndpointCandidates,
  InterconnectMember,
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
} from '../types/interconnect.types';
import { joinableLabel } from '../utils/interconnect-services.utils';

/** Requests of the add-on "Interconnect": networks, the service tab and every change. */
@Injectable()
export class InterconnectService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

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

  /** What a dialog asks for when it opens. */
  lookup(request: InterconnectLookupRequest): Observable<InterconnectLookupResult> {
    switch (request.kind) {
      case 'networks':
        return this.listNetworks(false);
      case 'services':
        return this.listJoinableServices(request.adminMode, request.userId);
      case 'subnets':
        return this.getSubnetCandidates(request.networkId, request.memberId, request.adminMode);
      case 'endpoints':
        return this.getLinkEndpointCandidates(request.networkId, request.linkId, request.adminMode);
      case 'deviceConfig':
        return this.getExternalConfig(request.networkId, request.memberId, request.adminMode);
    }
  }

  /** Email address of a network's owner, for the administration. */
  findOwnerEmail(userId: string): Observable<string | null> {
    return this.http
      .get<{ email?: string } | null>(`${this.api}/users/${encodeURIComponent(userId)}`)
      .pipe(map((user) => user?.email || null));
  }

  mutate(
    mutation: InterconnectMutation,
    adminMode = false,
    service?: { subscriptionId: string; itemId: string } | null,
  ): Observable<InterconnectMutationResult> {
    const base = this.networksBase(adminMode);
    const id = (value: string): string => encodeURIComponent(value);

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
}
