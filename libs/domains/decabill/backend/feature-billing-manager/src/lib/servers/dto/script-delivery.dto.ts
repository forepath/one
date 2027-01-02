/** How the cloud-init user data reached the server (admin detail only). */
export interface AdminScriptDeliveryDto {
  /**
   * `remote`: bootstrap stub fetching the payload from the billing API; `inline`: full script in the provider's user
   * data; `agent`: the node agent runs the script (the provider received the agent installer).
   */
  mode: 'remote' | 'inline' | 'agent';
  /** Agent mode only: how the installer reached the server (`remote` stub or `inline`). */
  installerMode: 'remote' | 'inline' | null;
  /** Remote only: `awaiting_fetch`, `fetched` (not acknowledged yet), `acknowledged` (verified and wiped) or `expired`. */
  state: 'awaiting_fetch' | 'fetched' | 'acknowledged' | 'expired' | null;
  fetchCount: number;
  fetchedAt: string | null;
  acknowledgedAt: string | null;
  expiresAt: string | null;
}
