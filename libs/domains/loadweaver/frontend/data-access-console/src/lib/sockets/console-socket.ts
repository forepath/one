import { inject, Injectable } from '@angular/core';
import {
  createSocketAuthOption,
  OidcAuthService,
  resolveAuthorizationHeader$,
  type SocketAuthPayload,
} from '@forepath/identity/frontend';
import {
  ENVIRONMENT,
  type LoadweaverConsoleEnvironment,
  type LoadweaverConsoleWebsocket,
} from '@forepath/loadweaver/frontend/util-configuration';
import { firstValueFrom } from 'rxjs';
import { io, type Socket } from 'socket.io-client';

import { ConsoleEndpointService } from '../services/console-endpoint.service';

import { FleetRelaySocket } from './fleet-relay-socket';

/**
 * Opens the control plane's Socket.IO namespaces with the console's credentials. Browsers can't send headers on
 * WebSockets, so the bearer token goes in the handshake's `auth` (the gateways read it from there).
 */
@Injectable({ providedIn: 'root' })
export class ConsoleSocketService {
  private readonly environment = inject<LoadweaverConsoleEnvironment>(ENVIRONMENT);
  private readonly oidcAuthService = inject(OidcAuthService, { optional: true });
  private readonly endpoints = inject(ConsoleEndpointService);

  /** The console's `Authorization` value for the current auth mode (api-key, mtls, users / saml JWT, oidc token). */
  authHeader(): Promise<string | null> {
    return firstValueFrom(resolveAuthorizationHeader$(this.environment.authentication.config, this.oidcAuthService));
  }

  /**
   * A connected (or connecting) socket for a namespace; `null` without a URL or credentials (checked up front). In
   * fleet mode it is the namespace of the active cluster through the fleet's socket relay ({@link FleetRelaySocket}).
   */
  async open(endpoint: LoadweaverConsoleWebsocket): Promise<Socket | null> {
    if (this.endpoints.fleetMode) {
      const clusterId = this.endpoints.activeClusterId();
      const fleetUrl = this.endpoints.fleetSocketUrl();
      const fleetAuthorization = await this.authHeader();

      if (!clusterId || !fleetUrl || !fleetAuthorization) return null;

      return new FleetRelaySocket(this.connect(fleetUrl), clusterId, endpoint).asSocket();
    }

    const url = this.endpoints.clusterSocketUrl(endpoint);
    const authorization = await this.authHeader();

    if (!url || !authorization) return null;

    return this.connect(url);
  }

  private connect(url: string): Socket {
    return io(url, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.5,
      // A callback: every (re)connect resolves a fresh credential (OIDC tokens and mTLS assertions expire; a reconnect
      // must not reuse one).
      auth: (cb: (data: SocketAuthPayload) => void) =>
        void this.authHeader().then((header) => {
          const option = createSocketAuthOption(this.environment.authentication.config, header ?? '');

          if (typeof option === 'function') {
            option(cb);
          } else {
            cb(option);
          }
        }),
    });
  }
}
