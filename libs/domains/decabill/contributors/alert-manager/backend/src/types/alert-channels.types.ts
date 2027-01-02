/** Where a channel sends to. Chat webhook URLs contain their access token, so the whole address is a secret. */
export interface AlertChannelTarget {
  email?: string;
  url?: string;
  signingSecret?: string;
}
