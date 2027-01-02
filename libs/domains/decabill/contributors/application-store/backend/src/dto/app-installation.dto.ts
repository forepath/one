import type {
  AppLimitOverrides,
  LocalizedTextValue,
  PortBinding,
  TemplateTarget,
} from '@forepath/decabill/shared/util-app-store';

import type {
  AppInstallationStatus,
  AppInstallationStatusCode,
  AppOperationKind,
  AppOperationStatus,
} from '../types/application-store.types';

export interface AppInstallationDto {
  id: string;
  /** Null in a swarm. */
  subscriptionId: string | null;
  itemId: string | null;
  /** Name of the server; null in a swarm. */
  serverName: string | null;
  target: TemplateTarget;
  /**
   * `openVolumes`: volumes of the stack that wait for a decision. `uncheckedServers`: names of servers that do not
   * answer and therefore could not be searched for their data.
   */
  swarm: {
    id: string;
    name: string | null;
    stackId: string | null;
    openVolumes: number;
    uncheckedServers: string[];
  } | null;
  repositoryId: string | null;
  repositoryName: string;
  app: string;
  title: LocalizedTextValue | null;
  version: string;
  appVersion: string;
  name: string;
  project: string;
  role: 'app' | 'ingress';
  status: AppInstallationStatus;
  statusMessage: string | null;
  /** Reason for translations (swarms). */
  statusCode: AppInstallationStatusCode | null;
  takedownReason: string | null;
  /** Newer installable version the installation may update to. */
  updateAvailable: string | null;
  runningCount: number;
  containerCount: number;
  bindings: {
    ports: Record<string, PortBinding>;
    http: Record<
      string,
      {
        enabled: boolean;
        kind: 'service' | 'random' | 'dns' | 'custom';
        fqdn: string;
        grantId?: string;
        recordName?: string;
      }
    >;
    dependencies: Record<string, { mode: 'bundled' | 'app'; installationId?: string }>;
    networks: string[];
    /** Limits that differ from the suggestions of the version; missing: the application has none. */
    limits?: AppLimitOverrides;
  };
  /** Customer-entered values (secrets masked unless revealed). */
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  pendingOperation: {
    id: string;
    kind: AppOperationKind;
    status: AppOperationStatus;
    /** Swarms: only waits for its containers. A change, another entry server or the removal can take its place. */
    settling?: boolean;
  } | null;
  lastDeployedAt: string | null;
  createdAt: string;
}

export interface AppOperationDto {
  id: string;
  kind: AppOperationKind;
  status: AppOperationStatus;
  params: Record<string, unknown>;
  error: string | null;
  /** `replaced`: a newer change took its place while it was waiting. */
  errorCode: AppInstallationStatusCode | 'replaced' | null;
  log: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface AppInstallationPreviewDto {
  project: string;
  composeYaml: string;
  env: string;
  /** Origin for a detached Container Manager project (`application-store:<app>@<version>`). */
  origin: string;
  warnings: string[];
}
