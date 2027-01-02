import type { AppTarget, AppText, PortMode } from '../types/application-store.types';
import { targetsOf } from '../utils/app-store-targets.utils';

/** Text of a template in the console locale (English fallback). */
export function appText(text: AppText | null | undefined, locale: string, fallback = ''): string {
  if (!text) return fallback;

  return (locale.toLowerCase().startsWith('de') ? text.de : undefined) ?? text.en ?? fallback;
}

/** Names of the catalog's categories. */
export function appCategoryLabels(): Record<string, string> {
  return {
    ai: $localize`:@@application-store-categoryAi:AI`,
    analytics: $localize`:@@application-store-categoryAnalytics:Analytics`,
    automation: $localize`:@@application-store-categoryAutomation:Automation`,
    billing: $localize`:@@application-store-categoryBilling:Billing`,
    business: $localize`:@@application-store-categoryBusiness:Business`,
    cache: $localize`:@@application-store-categoryCache:Cache`,
    cms: $localize`:@@application-store-categoryCms:Content management`,
    crm: $localize`:@@application-store-categoryCrm:Customer relations`,
    database: $localize`:@@application-store-categoryDatabase:Databases`,
    'developer-tools': $localize`:@@application-store-categoryDeveloperTools:Developer tools`,
    'e-commerce': $localize`:@@application-store-categoryECommerce:Online shops`,
    education: $localize`:@@application-store-categoryEducation:Learning`,
    framework: $localize`:@@application-store-categoryFramework:Frameworks`,
    identity: $localize`:@@application-store-categoryIdentity:Identity`,
    iot: $localize`:@@application-store-categoryIot:IoT`,
    'it-management': $localize`:@@application-store-categoryItManagement:IT management`,
    knowledge: $localize`:@@application-store-categoryKnowledge:Knowledge`,
    marketing: $localize`:@@application-store-categoryMarketing:Marketing`,
    media: $localize`:@@application-store-categoryMedia:Media`,
    messaging: $localize`:@@application-store-categoryMessaging:Messaging`,
    monitoring: $localize`:@@application-store-categoryMonitoring:Monitoring`,
    networking: $localize`:@@application-store-categoryNetworking:Networking`,
    productivity: $localize`:@@application-store-categoryProductivity:Productivity`,
    'project-management': $localize`:@@application-store-categoryProjectManagement:Project management`,
    runtime: $localize`:@@application-store-categoryRuntime:Programming languages`,
    search: $localize`:@@application-store-categorySearch:Search`,
    security: $localize`:@@application-store-categorySecurity:Security`,
    storage: $localize`:@@application-store-categoryStorage:Storage`,
    telephony: $localize`:@@application-store-categoryTelephony:Telephony`,
    website: $localize`:@@application-store-categoryWebsite:Websites`,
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

export function targetLabels(): Record<AppTarget, string> {
  return {
    server: $localize`:@@application-store-targetServer:Server`,
    swarm: $localize`:@@application-store-targetSwarm:Swarm`,
  };
}

/** `Server, Swarm`: where an application can run. */
export function targetsText(app: Parameters<typeof targetsOf>[0]): string {
  const labels = targetLabels();

  return targetsOf(app)
    .map((target) => labels[target])
    .join(', ');
}

export function portModeLabels(): Record<PortMode, string> {
  return {
    private: $localize`:@@application-store-portPrivate:Private (only other containers of the app)`,
    localhost: $localize`:@@application-store-portLocalhost:This server only (127.0.0.1)`,
    address: $localize`:@@application-store-portAddress:One address of the server (e.g. a private network)`,
    public: $localize`:@@application-store-portPublic:Public (every address of the server)`,
  };
}

/** Published ports of a swarm are open on all of its servers. */
export function swarmPortModeLabels(): Record<PortMode, string> {
  return {
    ...portModeLabels(),
    private: $localize`:@@application-store-portSwarmPrivate:Private (not published)`,
    public: $localize`:@@application-store-portSwarmPublic:Public (every server of the swarm)`,
  };
}

export function moduleLabels(): Record<string, string> {
  return {
    'dns-manager': $localize`:@@application-store-moduleDnsManager:DNS`,
    'network-manager': $localize`:@@application-store-moduleNetworkManager:Network`,
    interconnect: $localize`:@@application-store-moduleInterconnect:Interconnect`,
  };
}

/** Who answers for the images; shown in the store and in the first step of the install wizard (advanced mode skips the review). */
export function appImageNotice(): string {
  return $localize`:@@application-store-imageNotice:Applications run from container images. The distributor of each image is responsible for its content and security.`;
}
