/** An application that is installed on a server. */
export interface AppStoreProjectRef {
  installationId: string;
  name: string;
  /** Compose project on the server. */
  project: string;
}
