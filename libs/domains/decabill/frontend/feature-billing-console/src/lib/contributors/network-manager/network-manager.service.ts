import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { NetworkChangeRequest, NetworkChangeResult, NetworkManagerOverview } from './network-manager.types';

@Injectable({
  providedIn: 'root',
})
export class NetworkManagerService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private basePath(subscriptionId: string, itemId: string, adminMode: boolean): string {
    const api = this.environment.billing.urls.restApi;

    return adminMode
      ? `${api}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/network-manager`
      : `${api}/subscriptions/${subscriptionId}/items/${itemId}/network-manager`;
  }

  /** Firewall, interfaces, routes, forwarding, NAT and recent changes (read live from the server). */
  getOverview(subscriptionId: string, itemId: string, adminMode = false): Observable<NetworkManagerOverview> {
    return this.http.get<NetworkManagerOverview>(this.basePath(subscriptionId, itemId, adminMode));
  }

  /** Installs the tooling in the background (removal only happens when the add-on leaves the service). */
  installTooling(subscriptionId: string, itemId: string, adminMode = false): Observable<{ started: boolean }> {
    return this.http.post<{ started: boolean }>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/tooling/install`,
      {},
    );
  }

  applyChange(
    subscriptionId: string,
    itemId: string,
    change: NetworkChangeRequest,
    adminMode = false,
  ): Observable<NetworkChangeResult> {
    const base = this.basePath(subscriptionId, itemId, adminMode);
    const id = (value: string) => encodeURIComponent(value);

    switch (change.type) {
      case 'enableFirewall':
        return this.http.post<NetworkChangeResult>(`${base}/firewall/enable`, { ports: change.ports });
      case 'disableFirewall':
        return this.http.post<NetworkChangeResult>(`${base}/firewall/disable`, {});
      case 'createRule':
        return this.http.post<NetworkChangeResult>(`${base}/firewall/rules`, change.rule);
      case 'deleteRule':
        return this.http.delete<NetworkChangeResult>(`${base}/firewall/rules/${id(change.ruleId)}`);
      case 'addAddress':
        return this.http.post<NetworkChangeResult>(`${base}/addresses`, {
          interface: change.interface,
          address: change.address,
        });
      case 'removeAddress':
        return this.http.delete<NetworkChangeResult>(`${base}/addresses/${id(change.entryId)}`);
      case 'addRoute':
        return this.http.post<NetworkChangeResult>(`${base}/routes`, change.route);
      case 'removeRoute':
        return this.http.delete<NetworkChangeResult>(`${base}/routes/${id(change.entryId)}`);
      case 'setForwarding':
        return this.http.put<NetworkChangeResult>(`${base}/forwarding`, {
          family: change.family,
          enabled: change.enabled,
        });
      case 'addMasquerade':
        return this.http.post<NetworkChangeResult>(`${base}/masquerades`, {
          interface: change.interface,
          source: change.source,
        });
      case 'removeMasquerade':
        return this.http.delete<NetworkChangeResult>(`${base}/masquerades/${id(change.entryId)}`);
      case 'setLinkState':
        return this.http.put<NetworkChangeResult>(`${base}/interfaces/${id(change.interface)}/state`, {
          state: change.state,
        });
      case 'createBond':
        return this.http.post<NetworkChangeResult>(`${base}/bonds`, change.bond);
      case 'updateBond':
        return this.http.patch<NetworkChangeResult>(`${base}/bonds/${id(change.entryId)}`, change.bond);
      case 'deleteBond':
        return this.http.delete<NetworkChangeResult>(`${base}/bonds/${id(change.entryId)}`);
      case 'createVlan':
        return this.http.post<NetworkChangeResult>(`${base}/vlans`, change.vlan);
      case 'updateVlan':
        return this.http.patch<NetworkChangeResult>(`${base}/vlans/${id(change.entryId)}`, change.vlan);
      case 'deleteVlan':
        return this.http.delete<NetworkChangeResult>(`${base}/vlans/${id(change.entryId)}`);
    }
  }
}
