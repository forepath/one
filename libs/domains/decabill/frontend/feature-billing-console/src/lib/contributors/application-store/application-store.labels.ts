import type { HttpErrorResponse } from '@angular/common/http';

import type { AppInstallationStatus, AppOperationKind, AppText, PortMode } from './application-store.types';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** Text of a template in the console locale (English fallback). */
export function appText(text: AppText | null | undefined, locale: string, fallback = ''): string {
  if (!text) return fallback;

  return (locale.toLowerCase().startsWith('de') ? text.de : undefined) ?? text.en ?? fallback;
}

/** Names of the catalog's categories. */
export function appCategoryLabels(): Record<string, string> {
  return {
    ai: $localize`:@@featureAppStore-categoryAi:AI`,
    analytics: $localize`:@@featureAppStore-categoryAnalytics:Analytics`,
    automation: $localize`:@@featureAppStore-categoryAutomation:Automation`,
    billing: $localize`:@@featureAppStore-categoryBilling:Billing`,
    business: $localize`:@@featureAppStore-categoryBusiness:Business`,
    cache: $localize`:@@featureAppStore-categoryCache:Cache`,
    cms: $localize`:@@featureAppStore-categoryCms:Content management`,
    crm: $localize`:@@featureAppStore-categoryCrm:Customer relations`,
    database: $localize`:@@featureAppStore-categoryDatabase:Databases`,
    'developer-tools': $localize`:@@featureAppStore-categoryDeveloperTools:Developer tools`,
    'e-commerce': $localize`:@@featureAppStore-categoryECommerce:Online shops`,
    education: $localize`:@@featureAppStore-categoryEducation:Learning`,
    framework: $localize`:@@featureAppStore-categoryFramework:Frameworks`,
    identity: $localize`:@@featureAppStore-categoryIdentity:Identity`,
    iot: $localize`:@@featureAppStore-categoryIot:IoT`,
    'it-management': $localize`:@@featureAppStore-categoryItManagement:IT management`,
    knowledge: $localize`:@@featureAppStore-categoryKnowledge:Knowledge`,
    marketing: $localize`:@@featureAppStore-categoryMarketing:Marketing`,
    media: $localize`:@@featureAppStore-categoryMedia:Media`,
    messaging: $localize`:@@featureAppStore-categoryMessaging:Messaging`,
    monitoring: $localize`:@@featureAppStore-categoryMonitoring:Monitoring`,
    networking: $localize`:@@featureAppStore-categoryNetworking:Networking`,
    productivity: $localize`:@@featureAppStore-categoryProductivity:Productivity`,
    'project-management': $localize`:@@featureAppStore-categoryProjectManagement:Project management`,
    runtime: $localize`:@@featureAppStore-categoryRuntime:Programming languages`,
    search: $localize`:@@featureAppStore-categorySearch:Search`,
    security: $localize`:@@featureAppStore-categorySecurity:Security`,
    storage: $localize`:@@featureAppStore-categoryStorage:Storage`,
    telephony: $localize`:@@featureAppStore-categoryTelephony:Telephony`,
    website: $localize`:@@featureAppStore-categoryWebsite:Websites`,
  };
}

/** Name of a category; repositories may use categories the console does not know, those show their id. */
export function appCategoryLabel(labels: Record<string, string>, category: string): string {
  return Object.hasOwn(labels, category) ? labels[category] : category;
}

/** Categories of the given applications as filter options, sorted by name. */
export function appCategoryOptions(
  apps: ReadonlyArray<{ categories: string[] }>,
  labels: Record<string, string>,
): Array<{ id: string; label: string }> {
  return [...new Set(apps.flatMap((app) => app.categories))]
    .map((id) => ({ id, label: appCategoryLabel(labels, id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function installationStatusLabels(): Record<AppInstallationStatus, string> {
  return {
    queued: $localize`:@@featureAppStore-statusQueued:Queued`,
    installing: $localize`:@@featureAppStore-statusInstalling:Installing`,
    running: $localize`:@@featureAppStore-statusRunning:Running`,
    degraded: $localize`:@@featureAppStore-statusDegraded:Needs attention`,
    stopped: $localize`:@@featureAppStore-statusStopped:Stopped`,
    updating: $localize`:@@featureAppStore-statusUpdating:Updating`,
    removing: $localize`:@@featureAppStore-statusRemoving:Removing`,
    failed: $localize`:@@featureAppStore-statusFailed:Failed`,
  };
}

export function installationStatusTone(status: AppInstallationStatus): BadgeTone {
  switch (status) {
    case 'running':
      return 'success';
    case 'degraded':
    case 'stopped':
      return 'warning';
    case 'failed':
      return 'danger';
    case 'queued':
    case 'installing':
    case 'updating':
    case 'removing':
      return 'info';
  }
}

/** Statuses during which an operation is in progress (polling, actions locked). */
export function isBusyStatus(status: AppInstallationStatus): boolean {
  return ['queued', 'installing', 'updating', 'removing'].includes(status);
}

export function portModeLabels(): Record<PortMode, string> {
  return {
    private: $localize`:@@featureAppStore-portPrivate:Private (only other containers of the app)`,
    localhost: $localize`:@@featureAppStore-portLocalhost:This server only (127.0.0.1)`,
    address: $localize`:@@featureAppStore-portAddress:One address of the server (e.g. a private network)`,
    public: $localize`:@@featureAppStore-portPublic:Public (every address of the server)`,
  };
}

export function operationLabels(): Record<AppOperationKind, string> {
  return {
    install: $localize`:@@featureAppStore-opInstall:Installation`,
    update: $localize`:@@featureAppStore-opUpdate:Update`,
    reconfigure: $localize`:@@featureAppStore-opReconfigure:Settings change`,
    redeploy: $localize`:@@featureAppStore-opRedeploy:Redeployment`,
    uninstall: $localize`:@@featureAppStore-opUninstall:Removal`,
  };
}

export function moduleLabels(): Record<string, string> {
  return {
    'dns-manager': $localize`:@@featureAppStore-moduleDnsManager:DNS`,
    'network-manager': $localize`:@@featureAppStore-moduleNetworkManager:Network`,
    interconnect: $localize`:@@featureAppStore-moduleInterconnect:Interconnect`,
  };
}

/** Message of an API error (the store's 400s list every problem). */
export function appStoreErrorMessage(error: unknown): string {
  const response = error as HttpErrorResponse;
  const body = response?.error as {
    message?: string | string[];
    issues?: Array<{ key: string; message: string }>;
  } | null;

  if (body?.issues?.length) {
    return body.issues.map((issue) => `${issue.key}: ${issue.message}`).join('\n');
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  if (typeof body?.message === 'string' && body.message) return body.message;

  return $localize`:@@featureAppStore-genericError:The request failed. Please try again.`;
}

/** Who answers for the images; shown in the store and in the first step of the install wizard (advanced mode skips the review). */
export function appImageNotice(): string {
  return $localize`:@@featureAppStore-imageNotice:Applications run from container images. The distributor of each image is responsible for its content and security.`;
}
