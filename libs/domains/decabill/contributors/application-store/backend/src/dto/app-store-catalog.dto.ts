import type {
  AppServiceSuggestion,
  LintIssue,
  LocalizedTextValue,
  PortMode,
  TemplateTarget,
} from '@forepath/decabill/shared/util-app-store';

export interface AppStoreVersionSummaryDto {
  version: string;
  appVersion: string;
  channel: 'stable' | 'beta';
  installable: boolean;
  /** Where it runs. */
  targets: TemplateTarget[];
  deprecated: string | null;
}

export interface AppStoreAppDto {
  repositoryId: string;
  repositoryName: string;
  /** From the default repository (trusted, Decabill's official templates). */
  official: boolean;
  name: string;
  title: LocalizedTextValue;
  summary: LocalizedTextValue;
  categories: string[];
  license: string;
  homepage: string | null;
  source: string | null;
  publisher: string | null;
  role: 'app' | 'ingress';
  deprecated: string | null;
  hasIcon: boolean;
  /** Newest installable stable version (else newest installable). */
  latestVersion: string | null;
  /** Where the latest version runs. */
  targets: TemplateTarget[];
  versions: AppStoreVersionSummaryDto[];
}

/** Safe subset of an app for websites (`GET /contributor/addon/application-store/public-apps`): no repository, source or version details. */
export interface PublicApplicationDto {
  name: string;
  title: LocalizedTextValue;
  summary: LocalizedTextValue;
  categories: string[];
  license: string;
  homepage: string | null;
  /** Upstream version of the newest installable template. */
  appVersion: string;
  /** Where it runs: on a single server, in a swarm. */
  targets: TemplateTarget[];
  /** SVG as `data:` URI; null without an icon. */
  icon: string | null;
  /** What the app needs at least; null when the template does not say. */
  minMemoryMb: number | null;
  minDiskGb: number | null;
}

export interface AppStoreEnvFieldDto {
  key: string;
  label: LocalizedTextValue | null;
  description: LocalizedTextValue | null;
  type: string;
  options: Array<{ value: string; label: LocalizedTextValue | null }>;
  required: boolean;
  secret: boolean;
  editable: 'always' | 'advanced' | 'never';
  generated: boolean;
  /** Static default without expressions (derived defaults are shown as "set automatically"). */
  defaultValue: string | null;
  derived: boolean;
  pattern: string | null;
  minLength: number | null;
  maxLength: number | null;
  when: { key: string; equals: string } | null;
}

export interface AppStoreTemplateDto {
  app: AppStoreAppDto;
  version: string;
  appVersion: string;
  channel: 'stable' | 'beta';
  installable: boolean;
  targets: TemplateTarget[];
  readme: LocalizedTextValue | null;
  releaseNotes: LocalizedTextValue | null;
  requires: { modules: string[]; host: string[] };
  resources: { minMemoryMb?: number; minCpus?: number; minDiskGb?: number } | null;
  /** Suggested limits of every service. */
  limits: AppServiceSuggestion[];
  compatibleOsImages: string[] | null;
  env: AppStoreEnvFieldDto[];
  ports: Array<{
    name: string;
    service: string;
    target: number;
    protocol: 'tcp' | 'udp';
    label: LocalizedTextValue | null;
    description: LocalizedTextValue | null;
    modes: PortMode[];
    default: PortMode;
    hostPort: number | null;
    /** Consecutive ports from `target` on; a range keeps its numbers on the server. */
    count: number;
  }>;
  http: Array<{
    name: string;
    service: string;
    port: number;
    label: LocalizedTextValue | null;
    hostname: 'required' | 'optional';
  }>;
  dependencies: Array<{
    name: string;
    app: string;
    version: string | null;
    label: LocalizedTextValue | null;
    bundled: boolean;
    /** Services that are left out when an installed application is used instead. */
    bundledServices: string[];
    default: 'bundled' | 'app';
  }>;
  outputs: Array<{ key: string; label: LocalizedTextValue | null; secret: boolean }>;
  attachNetworks: boolean;
  updatesFrom: string | null;
  /** Admins only. */
  lint?: LintIssue[];
}
