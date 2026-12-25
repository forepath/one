import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';

import {
  addClientUser,
  clearActiveClient,
  createClient,
  deleteClient,
  deleteProvisionedServer,
  loadClient,
  loadClientUsers,
  loadClients,
  loadClientsRailPage,
  loadMoreClients,
  loadProvisioningProviders,
  loadServerInfo,
  loadServerTypes,
  loadLocations,
  provisionServer,
  refreshClientIsolation,
  removeClientUser,
  setActiveClient,
  updateClient,
} from './clients.actions';
import {
  selectActiveClient,
  selectActiveClientId,
  selectActiveClientIsolation,
  selectAddingClientUser,
  selectClientById,
  selectClientReachabilityErrors,
  selectClientCreating,
  selectClientDeleting,
  selectClientIsolationError,
  selectClientLoading,
  selectClientUpdating,
  selectClients,
  selectClientsAppendError,
  selectClientsAppendLoading,
  selectClientsCount,
  selectClientsError,
  selectClientsHasMore,
  selectClientsLoading,
  selectClientsLoadingAny,
  selectClientsRailError,
  selectClientsRailHasNext,
  selectClientsRailLoading,
  selectClientsRailRows,
  selectClientUsers,
  selectDeletingProvisionedServer,
  selectHasClients,
  selectLoadingClientUsers,
  selectLoadingProviders,
  selectLoadingServerInfo,
  selectLoadingServerTypes,
  selectLoadingLocations,
  selectLocations,
  selectProvisioning,
  selectProvisioningProviders,
  selectRefreshingClientIsolation,
  selectRemovingClientUser,
  selectSelectedClient,
  selectServerInfo,
  selectServerTypes,
} from './clients.selectors';
import type {
  AddClientUserDto,
  ClientIsolationSummaryDto,
  ClientResponseDto,
  ClientUserResponseDto,
  ClientsRailPageQuery,
  CreateClientDto,
  ListClientsParams,
  ProvisionServerDto,
  ProviderLocation,
  ServerInfo,
  ServerType,
  UpdateClientDto,
} from './clients.types';

/**
 * Facade for clients state management.
 * Provides a clean API for components to interact with clients state
 * without directly accessing the NgRx store.
 */
@Injectable({
  providedIn: 'root',
})
export class ClientsFacade {
  private readonly store = inject(Store);

  // State observables
  readonly clients$: Observable<ClientResponseDto[]> = this.store.select(selectClients);
  readonly selectedClient$: Observable<ClientResponseDto | null> = this.store.select(selectSelectedClient);
  readonly activeClientId$: Observable<string | null> = this.store.select(selectActiveClientId);
  readonly activeClient$: Observable<ClientResponseDto | null> = this.store.select(selectActiveClient);
  readonly activeClientIsolation$: Observable<ClientIsolationSummaryDto | null> =
    this.store.select(selectActiveClientIsolation);

  // Loading state observables
  readonly loading$: Observable<boolean> = this.store.select(selectClientsLoading);
  readonly loadingClient$: Observable<boolean> = this.store.select(selectClientLoading);
  readonly creating$: Observable<boolean> = this.store.select(selectClientCreating);
  readonly updating$: Observable<boolean> = this.store.select(selectClientUpdating);
  readonly deleting$: Observable<boolean> = this.store.select(selectClientDeleting);
  readonly loadingAny$: Observable<boolean> = this.store.select(selectClientsLoadingAny);

  // Error observable
  readonly error$: Observable<string | null> = this.store.select(selectClientsError);

  // Infinite scroll
  readonly hasMore$: Observable<boolean> = this.store.select(selectClientsHasMore);
  readonly appendLoading$: Observable<boolean> = this.store.select(selectClientsAppendLoading);
  readonly appendError$: Observable<string | null> = this.store.select(selectClientsAppendError);

  // Workspaces rail (replace-page server paging, independent of the append-style list above)
  readonly railRows$: Observable<ClientResponseDto[]> = this.store.select(selectClientsRailRows);
  readonly railHasNext$: Observable<boolean> = this.store.select(selectClientsRailHasNext);
  readonly railLoading$: Observable<boolean> = this.store.select(selectClientsRailLoading);
  readonly railError$: Observable<string | null> = this.store.select(selectClientsRailError);

  // Derived state observables
  readonly clientsCount$: Observable<number> = this.store.select(selectClientsCount);
  readonly hasClients$: Observable<boolean> = this.store.select(selectHasClients);

  /**
   * Load clients (resets list to the first page).
   */
  loadClients(params?: ListClientsParams): void {
    this.store.dispatch(loadClients({ params }));
  }

  /**
   * Append the next page of clients when hasMore is true.
   */
  loadMoreClients(): void {
    this.store.dispatch(loadMoreClients());
  }

  /**
   * Load one page of the workspaces rail; replaces the rail rows (`silent` keeps them visible while reloading).
   */
  loadClientsRailPage(query: ClientsRailPageQuery, silent = false): void {
    this.store.dispatch(loadClientsRailPage({ query, ...(silent && { silent }) }));
  }

  /**
   * Load a specific client by ID.
   */
  loadClient(id: string): void {
    this.store.dispatch(loadClient({ id }));
  }

  /**
   * Create a new client.
   */
  createClient(client: CreateClientDto): void {
    this.store.dispatch(createClient({ client }));
  }

  /**
   * Update an existing client.
   */
  updateClient(id: string, client: UpdateClientDto): void {
    this.store.dispatch(updateClient({ id, client }));
  }

  /**
   * Delete a client.
   */
  deleteClient(id: string): void {
    this.store.dispatch(deleteClient({ id }));
  }

  /**
   * Set the active client by ID.
   */
  setActiveClient(id: string): void {
    this.store.dispatch(setActiveClient({ id }));
  }

  /**
   * Clear the active client.
   */
  clearActiveClient(): void {
    this.store.dispatch(clearActiveClient());
  }

  /**
   * Get a client by ID as an observable.
   * @param id - The client ID
   * @returns Observable of the client or null if not found
   */
  getClientById$(id: string): Observable<ClientResponseDto | null> {
    return this.store.select(selectClientById(id));
  }

  // Container isolation

  /**
   * Reload the container isolation levels of a workspace host.
   * @param clientId - The client ID
   * @param probe - Re-run the runtime probes on the host first (workspace managers only)
   */
  refreshClientIsolation(clientId: string, probe = false): void {
    this.store.dispatch(refreshClientIsolation({ clientId, probe }));
  }

  /**
   * Get the refreshing state of a workspace host's isolation levels as an observable.
   * @param clientId - The client ID
   * @returns Observable of refreshing state
   */
  isRefreshingClientIsolation$(clientId: string): Observable<boolean> {
    return this.store.select(selectRefreshingClientIsolation(clientId));
  }

  /**
   * Get the last isolation refresh error of a workspace host as an observable.
   * @param clientId - The client ID
   * @returns Observable of the error message or null
   */
  getClientIsolationError$(clientId: string): Observable<string | null> {
    return this.store.select(selectClientIsolationError(clientId));
  }

  /** Workspaces flagged unreachable by the one-time list ping (clientId → reason). */
  readonly reachabilityErrors$: Observable<Record<string, string>> = this.store.select(selectClientReachabilityErrors);

  // Provisioning state observables
  readonly provisioningProviders$: Observable<Array<{ type: string; displayName: string }>> =
    this.store.select(selectProvisioningProviders);
  readonly loadingProviders$: Observable<boolean> = this.store.select(selectLoadingProviders);
  readonly provisioning$: Observable<boolean> = this.store.select(selectProvisioning);

  /**
   * Get server types for a provider as an observable.
   * @param providerType - The provider type
   * @returns Observable of server types array
   */
  getServerTypes$(providerType: string): Observable<ServerType[]> {
    return this.store.select(selectServerTypes(providerType));
  }

  /**
   * Get loading state for server types as an observable.
   * @param providerType - The provider type
   * @returns Observable of loading state
   */
  getLoadingServerTypes$(providerType: string): Observable<boolean> {
    return this.store.select(selectLoadingServerTypes(providerType));
  }

  /**
   * Get locations for a provider as an observable.
   */
  getLocations$(providerType: string): Observable<ProviderLocation[]> {
    return this.store.select(selectLocations(providerType));
  }

  /**
   * Get loading state for locations as an observable.
   */
  getLoadingLocations$(providerType: string): Observable<boolean> {
    return this.store.select(selectLoadingLocations(providerType));
  }

  /**
   * Get server info for a client as an observable.
   * @param clientId - The client ID
   * @returns Observable of server info or undefined
   */
  getServerInfo$(clientId: string): Observable<ServerInfo | undefined> {
    return this.store.select(selectServerInfo(clientId));
  }

  /**
   * Get loading state for server info as an observable.
   * @param clientId - The client ID
   * @returns Observable of loading state
   */
  getLoadingServerInfo$(clientId: string): Observable<boolean> {
    return this.store.select(selectLoadingServerInfo(clientId));
  }

  /**
   * Get deleting state for provisioned server as an observable.
   * @param clientId - The client ID
   * @returns Observable of deleting state
   */
  getDeletingProvisionedServer$(clientId: string): Observable<boolean> {
    return this.store.select(selectDeletingProvisionedServer(clientId));
  }

  /**
   * Load all available provisioning providers.
   */
  loadProvisioningProviders(): void {
    this.store.dispatch(loadProvisioningProviders());
  }

  /**
   * Load server types for a specific provider.
   * @param providerType - The provider type (e.g., 'hetzner')
   * @param location - Location the types and prices are for (default: the provider's default location)
   */
  loadServerTypes(providerType: string, location?: string): void {
    this.store.dispatch(loadServerTypes(location ? { providerType, location } : { providerType }));
  }

  /**
   * Load geography options for a specific provider.
   */
  loadLocations(providerType: string): void {
    this.store.dispatch(loadLocations({ providerType }));
  }

  /**
   * Provision a new server and create a client.
   * @param dto - Provisioning options
   */
  provisionServer(dto: ProvisionServerDto): void {
    this.store.dispatch(provisionServer({ dto }));
  }

  /**
   * Load server information for a provisioned client.
   * @param clientId - The client ID
   */
  loadServerInfo(clientId: string): void {
    this.store.dispatch(loadServerInfo({ clientId }));
  }

  /**
   * Delete a provisioned server and its associated client.
   * @param clientId - The client ID
   */
  deleteProvisionedServer(clientId: string): void {
    this.store.dispatch(deleteProvisionedServer({ clientId }));
  }

  // Client user management

  /**
   * Load users associated with a client.
   * @param clientId - The client ID
   */
  loadClientUsers(clientId: string): void {
    this.store.dispatch(loadClientUsers({ clientId }));
  }

  /**
   * Add a user to a client by email.
   * @param clientId - The client ID
   * @param dto - Email and role for the user to add
   */
  addClientUser(clientId: string, dto: AddClientUserDto): void {
    this.store.dispatch(addClientUser({ clientId, dto }));
  }

  /**
   * Remove a user from a client.
   * @param clientId - The client ID
   * @param relationshipId - The client-user relationship ID to remove
   */
  removeClientUser(clientId: string, relationshipId: string): void {
    this.store.dispatch(removeClientUser({ clientId, relationshipId }));
  }

  /**
   * Get client users as an observable.
   * @param clientId - The client ID
   * @returns Observable of client users array
   */
  getClientUsers$(clientId: string): Observable<ClientUserResponseDto[]> {
    return this.store.select(selectClientUsers(clientId));
  }

  /**
   * Get loading state for client users as an observable.
   * @param clientId - The client ID
   * @returns Observable of loading state
   */
  getLoadingClientUsers$(clientId: string): Observable<boolean> {
    return this.store.select(selectLoadingClientUsers(clientId));
  }

  /**
   * Get adding state for client user as an observable.
   * @param clientId - The client ID
   * @returns Observable of adding state
   */
  getAddingClientUser$(clientId: string): Observable<boolean> {
    return this.store.select(selectAddingClientUser(clientId));
  }

  /**
   * Get removing state for client user as an observable.
   * @param relationshipId - The relationship ID
   * @returns Observable of removing state
   */
  getRemovingClientUser$(relationshipId: string): Observable<boolean> {
    return this.store.select(selectRemovingClientUser(relationshipId));
  }
}
