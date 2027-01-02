import { inject } from '@angular/core';
import { ClientsFacade } from '@forepath/agenstra/frontend/data-access-agent-console';
import { map, type Observable } from 'rxjs';

/** Workspaces to which a webhook can be limited. Call it where `inject` works. */
export function listWebhookWorkspaces(): Observable<{ id: string; label: string }[]> {
  return inject(ClientsFacade).clients$.pipe(map((clients) => clients.map(({ id, name }) => ({ id, label: name }))));
}
