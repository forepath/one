/// <reference types="jest" />
import { NetworkManagerIpsCollectService } from '../services/ips/network-manager-ips-collect.service';
import { NetworkManagerIpsConfigService } from '../services/ips/network-manager-ips-config.service';
import { NetworkManagerIpsNoticesService } from '../services/ips/network-manager-ips-notices.service';
import { NetworkManagerIpsPresetsService } from '../services/ips/network-manager-ips-presets.service';
import { NetworkManagerIpsSetupService } from '../services/ips/network-manager-ips-setup.service';
import { NetworkManagerIpsService } from '../services/ips/network-manager-ips.service';
import { NetworkManagerAccessService } from '../services/network-manager-access.service';
import { NetworkManagerApiService } from '../services/network-manager-api.service';
import { NetworkManagerChangesService } from '../services/network-manager-changes.service';
import { NetworkManagerEntriesService } from '../services/network-manager-entries.service';
import { NetworkManagerFailuresService } from '../services/network-manager-failures.service';
import { NetworkManagerFirewallService } from '../services/network-manager-firewall.service';
import { NetworkManagerHostService } from '../services/network-manager-host.service';
import { NetworkManagerLinkChecksService } from '../services/network-manager-link-checks.service';
import { NetworkManagerLinksService } from '../services/network-manager-links.service';
import { NetworkManagerOverviewService } from '../services/network-manager-overview.service';
import { NetworkManagerOwnedChangesService } from '../services/network-manager-owned-changes.service';
import { NetworkManagerOwnersService } from '../services/network-manager-owners.service';
import { NetworkManagerReconcileService } from '../services/network-manager-reconcile.service';
import { NetworkManagerSetupService } from '../services/network-manager-setup.service';
import { NetworkManagerPresetAccessService } from '../services/presets/network-manager-preset-access.service';
import { NetworkManagerPresetApplyService } from '../services/presets/network-manager-preset-apply.service';
import { NetworkManagerPresetRolloutService } from '../services/presets/network-manager-preset-rollout.service';
import { NetworkManagerPresetRulesService } from '../services/presets/network-manager-preset-rules.service';
import { NetworkManagerPresetsService } from '../services/presets/network-manager-presets.service';
import { NetworkManagerServicePresetsService } from '../services/presets/network-manager-service-presets.service';

export type Mocks<TMethod extends string> = Record<TMethod, jest.Mock>;

/** What another add-on contributed to an extension point. */
export interface ContributedExtension {
  point: string;
  registration: { key: string };
  value: unknown;
}

/** What the services of a test work with. What a test leaves out is not there. */
export type NetworkFakes = Partial<
  Record<
    | 'subscriptions'
    | 'services'
    | 'subscriptionAddons'
    | 'plans'
    | 'addonModules'
    | 'registrations'
    | 'events'
    | 'auditLog'
    | 'offers'
    | 'notices'
    | 'nodes'
    | 'metricSamples'
    | 'rulesRepository'
    | 'entriesRepository'
    | 'changesRepository'
    | 'summariesRepository'
    | 'ipsRepository'
    | 'presetsRepository'
    | 'assignmentsRepository'
    | 'rolloutsRepository'
    | 'host',
    unknown
  >
>;

export interface NetworkServices {
  owners: NetworkManagerOwnersService;
  host: NetworkManagerHostService;
  access: NetworkManagerAccessService;
  reconcile: NetworkManagerReconcileService;
  changes: NetworkManagerChangesService;
  failures: NetworkManagerFailuresService;
  presetRules: NetworkManagerPresetRulesService;
  overview: NetworkManagerOverviewService;
  entries: NetworkManagerEntriesService;
  linkChecks: NetworkManagerLinkChecksService;
  links: NetworkManagerLinksService;
  firewall: NetworkManagerFirewallService;
  setup: NetworkManagerSetupService;
  ownedChanges: NetworkManagerOwnedChangesService;
  api: NetworkManagerApiService;
  ipsNotices: NetworkManagerIpsNoticesService;
  ipsConfig: NetworkManagerIpsConfigService;
  ipsCollect: NetworkManagerIpsCollectService;
  ipsSetup: NetworkManagerIpsSetupService;
  ipsPresets: NetworkManagerIpsPresetsService;
  ips: NetworkManagerIpsService;
  applyService: NetworkManagerPresetApplyService;
  rollout: NetworkManagerPresetRolloutService;
  presetAccess: NetworkManagerPresetAccessService;
  presets: NetworkManagerPresetsService;
  servicePresets: NetworkManagerServicePresetsService;
}

/** All services as the contributor connects them, on top of fakes. A fake `host` replaces the one that runs commands. */
export function createNetworkServices(fakes: NetworkFakes): NetworkServices {
  const owners = new NetworkManagerOwnersService(fakes.addonModules as never, fakes.registrations as never);
  const host =
    (fakes.host as NetworkManagerHostService | undefined) ??
    new NetworkManagerHostService(fakes.nodes as never, owners);
  const access = new NetworkManagerAccessService(
    fakes.subscriptions as never,
    fakes.services as never,
    fakes.subscriptionAddons as never,
    fakes.addonModules as never,
    fakes.events as never,
    fakes.auditLog as never,
    host,
  );
  const reconcile = new NetworkManagerReconcileService(
    fakes.subscriptions as never,
    fakes.events as never,
    host,
    fakes.changesRepository as never,
  );
  const changes = new NetworkManagerChangesService(access, host, reconcile, fakes.changesRepository as never);
  const failures = new NetworkManagerFailuresService(
    fakes.subscriptions as never,
    fakes.subscriptionAddons as never,
    fakes.plans as never,
    fakes.events as never,
  );
  const presetRules = new NetworkManagerPresetRulesService(
    fakes.assignmentsRepository as never,
    fakes.presetsRepository as never,
  );
  const overview = new NetworkManagerOverviewService(
    access,
    owners,
    host,
    reconcile,
    failures,
    presetRules,
    fakes.rulesRepository as never,
    fakes.entriesRepository as never,
    fakes.changesRepository as never,
    fakes.summariesRepository as never,
    fakes.ipsRepository as never,
    fakes.assignmentsRepository as never,
  );
  const entries = new NetworkManagerEntriesService(owners, changes, fakes.entriesRepository as never);
  const linkChecks = new NetworkManagerLinkChecksService(owners);
  const links = new NetworkManagerLinksService(owners, changes, entries, linkChecks, fakes.entriesRepository as never);
  const firewall = new NetworkManagerFirewallService(
    access,
    owners,
    changes,
    host,
    presetRules,
    fakes.rulesRepository as never,
    fakes.assignmentsRepository as never,
  );
  const setup = new NetworkManagerSetupService(
    fakes.services as never,
    access,
    host,
    overview,
    failures,
    owners,
    fakes.rulesRepository as never,
    fakes.entriesRepository as never,
    fakes.changesRepository as never,
    fakes.summariesRepository as never,
    fakes.assignmentsRepository as never,
  );
  const ownedChanges = new NetworkManagerOwnedChangesService(
    fakes.services as never,
    access,
    changes,
    host,
    owners,
    fakes.rulesRepository as never,
    fakes.entriesRepository as never,
  );
  const api = new NetworkManagerApiService(setup, ownedChanges);
  const ipsNotices = new NetworkManagerIpsNoticesService(fakes.notices as never);
  const ipsConfig = new NetworkManagerIpsConfigService(
    changes,
    host,
    owners,
    fakes.ipsRepository as never,
    fakes.assignmentsRepository as never,
  );
  const ipsCollect = new NetworkManagerIpsCollectService(
    fakes.subscriptionAddons as never,
    fakes.metricSamples as never,
    ipsConfig,
    ipsNotices,
    fakes.ipsRepository as never,
  );
  const ipsSetup = new NetworkManagerIpsSetupService(
    fakes.services as never,
    changes,
    host,
    ipsConfig,
    ipsCollect,
    ipsNotices,
    fakes.ipsRepository as never,
    fakes.assignmentsRepository as never,
  );
  const ipsPresets = new NetworkManagerIpsPresetsService(
    access,
    changes,
    ipsConfig,
    ipsSetup,
    fakes.ipsRepository as never,
  );
  const ips = new NetworkManagerIpsService(
    access,
    changes,
    host,
    ipsConfig,
    ipsSetup,
    fakes.ipsRepository as never,
    fakes.assignmentsRepository as never,
    fakes.presetsRepository as never,
  );
  const applyService = new NetworkManagerPresetApplyService(
    changes,
    presetRules,
    host,
    ipsPresets,
    fakes.rulesRepository as never,
    fakes.presetsRepository as never,
    fakes.assignmentsRepository as never,
  );
  const rollout = new NetworkManagerPresetRolloutService(
    access,
    applyService,
    fakes.presetsRepository as never,
    fakes.assignmentsRepository as never,
    fakes.rolloutsRepository as never,
    fakes.notices as never,
  );
  const presetAccess = new NetworkManagerPresetAccessService(
    fakes.services as never,
    fakes.presetsRepository as never,
    fakes.assignmentsRepository as never,
    fakes.rolloutsRepository as never,
  );
  const presets = new NetworkManagerPresetsService(
    access,
    fakes.services as never,
    fakes.subscriptionAddons as never,
    fakes.offers as never,
    fakes.auditLog as never,
    presetAccess,
    rollout,
    fakes.presetsRepository as never,
    fakes.assignmentsRepository as never,
  );
  const servicePresets = new NetworkManagerServicePresetsService(
    access,
    changes,
    ipsConfig,
    ipsPresets,
    applyService,
    rollout,
    presetAccess,
    fakes.presetsRepository as never,
    fakes.assignmentsRepository as never,
  );

  return {
    owners,
    host,
    access,
    reconcile,
    changes,
    failures,
    presetRules,
    overview,
    entries,
    linkChecks,
    links,
    firewall,
    setup,
    ownedChanges,
    api,
    ipsNotices,
    ipsConfig,
    ipsCollect,
    ipsSetup,
    ipsPresets,
    ips,
    applyService,
    rollout,
    presetAccess,
    presets,
    servicePresets,
  };
}
