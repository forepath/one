import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  OpencodeConfigService,
  type AgentEgressStatusDto,
  type InheritedAdditiveDto,
  type OpencodeConfigDto,
  type OpencodeMcpRuntimeStatus,
  type OpencodeMcpServerStatusDto,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import {
  migrateConfigV1ToV2,
  composeLayerOverlay,
  validateOverlayAgainstHeredity,
  enforceAllowDenyOnOverlay,
  INHERITED_MAP_ENTRY_OVERRIDE_KEYS,
  AGENT_CONFIG_TAB_LOCK_PATHS,
  isPathLocked,
  normalizeStoredLocks,
  parseTabIdFromLock,
  tabLockPointer,
  EGRESS_MODES,
  EGRESS_NETWORK_PROTOCOLS,
  MESSAGE_FILTER_ACTIONS,
  MESSAGE_FILTER_DIRECTIONS,
  type EffectivePlatformSecurityPolicy,
  type AgentConfigTabId,
  type EnforceAllowDenyContext,
  type JsonObject,
} from '@forepath/agenstra/shared/util-opencode-config';
import {
  CUSTOM_MCP_ALLOW_DENY_TOKEN,
  builtinMcpServerLabel,
  filterBuiltinMcpServersByAllowDeny,
  getBuiltinMcpServer,
  isCustomMcpAllowed,
  isMcpServerAllowed,
  mcpOAuthClientSecretKey,
  mcpServerConfigKey,
  resolveMcpAllowDenyIdentity,
  seedMcpServerFromCatalog,
  unusedBuiltinMcpServers,
  type OpencodeBuiltinMcpPackage,
  type OpencodeBuiltinMcpRemote,
  type OpencodeBuiltinMcpServer,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import {
  filterBuiltinProvidersByAllowDeny,
  formatProviderModelRef,
  getBuiltinProvider,
  isProviderAllowed,
  modelUnavailableReason,
  parseProviderModelRef,
  providersForKnownModelPicker,
  unavailableModelRefs,
  unusedBuiltinModelsForProvider,
  unusedBuiltinProviders,
  type OpencodeBuiltinProvider,
  type OpencodeUnavailableModelReason,
} from '@forepath/agenstra/shared/util-opencode-providers';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormTextDirective,
  FpcInputGroupComponent,
  FpcListComponent,
  FpcListEditorAddDirective,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcListItemComponent,
  FpcSpinnerComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTypeaheadSelectComponent,
} from '@forepath/shared/frontend/ui-components';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, tap } from 'rxjs/operators';

import {
  AgentConfigMapListComponent,
  type ConfigMapEntryBadge,
  type ConfigMapEntryView,
} from '../agent-config-map-list/agent-config-map-list.component';
import {
  AgentConfigPathListComponent,
  type PathListEntryView,
} from '../path-list/agent-config-path-list/agent-config-path-list.component';
import {
  classifyPathListValue,
  isEditableLocalPath,
  isLocalEditorPath,
  resolveLayerEditorPath,
} from '../path-list/path-list-value.util';
import { ProviderModelSelectComponent } from '../provider-model-select/provider-model-select.component';
import {
  ReferenceComboboxComponent,
  type ReferenceComboboxLoader,
  type ReferenceComboboxOption,
} from '../reference-combobox/reference-combobox.component';
import { commandAgentLoader as buildCommandAgentLoader } from '../reference-combobox/reference-loaders';
import { AgentConfigSettingsRowComponent } from '../settings-row/settings-row.component';

import {
  agentConfigAgentModeLabel,
  agentConfigDefaultOptionLabel,
  agentConfigShareLabel,
  agentConfigUpdateLabel,
} from './config-option-labels';
import { reportAgentConfigActionError, reportAgentConfigSaved } from './editor-feedback.util';
import {
  isDraftLockActive,
  isRowVisible as computeRowVisible,
  isTabLockedByParent as computeTabLockedByParent,
  isTabVisible as computeTabVisible,
  sectionVisible as computeSectionVisible,
} from './lock-visibility.util';
import { parseMcpAuthorizationResponse } from './mcp-authorization-response.util';
import {
  draftEgressPolicy,
  draftMessageFilterRules,
  editorLayerSource,
  nextMessageFilterRuleName,
  parseDestinationList,
  testEgressDestination,
  testMessageFilters,
} from './security-policy-editor.util';

type EditorLayer = 'global' | 'workspace' | 'agent';
type EditorMode = 'structured' | 'raw';
type PermissionEffect = 'allow' | 'deny' | 'ask';
type PolicyEffect = 'allow' | 'deny';

const NETWORK_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS'] as const;
const SHARE_OPTIONS = ['manual', 'auto', 'disabled'] as const;
const UPDATE_OPTIONS = ['true', 'false', 'notify'] as const;
const AGENT_MODES = ['primary', 'subagent', 'all'] as const;
const MCP_TYPES = ['local', 'remote'] as const;
const WEBSEARCH_PROVIDERS = ['exa', 'firecrawl', 'parallel', 'tavily', 'random'] as const;
const PERMISSION_EFFECTS: PermissionEffect[] = ['ask', 'allow', 'deny'];
const POLICY_EFFECTS: PolicyEffect[] = ['allow', 'deny'];
const POLICY_ACTIONS = ['provider.use', 'permission'] as const;
/** Select sentinel that reveals the free-text custom provider id field. */
const CUSTOM_PROVIDER_SELECT_VALUE = '__custom__';
/** Select sentinel that reveals the free-text custom MCP server id field. */
const CUSTOM_MCP_SELECT_VALUE = '__custom__';
/** Path segments that would reach `Object.prototype` instead of an own config key. */
const UNSAFE_PATH_SEGMENTS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function hasUnsafePathSegment(segments: readonly string[]): boolean {
  return segments.some((segment) => UNSAFE_PATH_SEGMENTS.has(segment));
}

function isPlainObject(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

@Component({
  selector: 'agenstra-agent-config-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.agent-config-editor--page]': "presentation() === 'page'",
  },
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormTextDirective,
    FpcInputGroupComponent,
    FpcListComponent,
    FpcListEditorAddDirective,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcListItemComponent,
    FpcSpinnerComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTypeaheadSelectComponent,
    AgentConfigMapListComponent,
    AgentConfigPathListComponent,
    AgentConfigSettingsRowComponent,
    ProviderModelSelectComponent,
    ReferenceComboboxComponent,
  ],
  templateUrl: './agent-config-editor.component.html',
  styleUrl: './agent-config-editor.component.scss',
})
export class AgentConfigEditorComponent implements OnInit {
  private readonly opencodeConfigService = inject(OpencodeConfigService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly layer = input.required<EditorLayer>();
  readonly clientId = input<string | null>(null);
  readonly agentId = input<string | null>(null);
  readonly presentation = input<'page' | 'modal'>('page');

  readonly saved = output<OpencodeConfigDto>();
  readonly cancelled = output<void>();
  /** Request to open a local path in the layer virtual editor / studio. */
  readonly editPathFile = output<string>();
  /** Open an external URL (skills/instructions/repository). */
  readonly openExternalUrl = output<string>();

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly mode = signal<EditorMode>('structured');
  readonly settingsTab = signal('general');
  readonly config = signal<JsonObject>({});
  /** Raw JSON overrides for this layer (merged over `config`). */
  readonly overrides = signal<JsonObject>({});
  /** Full merged effective config for inherited map summaries (agent -> workspace -> global). */
  readonly effective = signal<JsonObject>({});
  readonly rawJson = signal('{}');
  readonly rawError = signal<string | null>(null);
  readonly overridesJson = signal('{}');
  readonly overridesError = signal<string | null>(null);
  readonly lockedPaths = signal<string[]>([]);
  /** Explicit locks authored on this layer (global / workspace). */
  readonly locks = signal<string[]>([]);
  readonly inheritedAdditive = signal<InheritedAdditiveDto[]>([]);
  readonly secretKeys = signal<string[]>([]);
  /** Effective platform security policy resolved by the server (provenance per entry). */
  readonly platformPolicy = signal<EffectivePlatformSecurityPolicy | null>(null);
  /** Egress guard status of the environment (agent layer only). */
  readonly egressStatus = signal<AgentEgressStatusDto | null>(null);
  /** Whitelisted refs the environment's OpenCode did not offer after the last sync (environment layer only). */
  readonly syncUnavailableModels = signal<readonly string[]>([]);
  readonly egressTestInput = signal('');
  readonly messageFilterTestInput = signal('');
  readonly messageFilterTestDirection = signal<'incoming' | 'outgoing'>('incoming');
  readonly egressModes = EGRESS_MODES;
  readonly egressFlagRows = [
    {
      key: 'block_private_networks',
      hint: 'blockPrivateNetworks',
      title: $localize`:@@featureAgentConfig-fieldEgressBlockPrivate:Block private networks`,
      help: $localize`:@@featureAgentConfig-fieldEgressBlockPrivateHelp:Deny loopback, private and metadata addresses unless allowed`,
    },
    {
      key: 'block_ip_literals',
      hint: 'blockIpLiterals',
      title: $localize`:@@featureAgentConfig-fieldEgressBlockIpLiterals:Block IP literals`,
      help: $localize`:@@featureAgentConfig-fieldEgressBlockIpLiteralsHelp:Deny raw IP addresses (and TLS without hostname) unless allowed`,
    },
    {
      key: 'log_allowed',
      hint: 'logAllowed',
      title: $localize`:@@featureAgentConfig-fieldEgressLogAllowed:Record allowed traffic`,
      help: $localize`:@@featureAgentConfig-fieldEgressLogAllowedHelp:Also log allowed destinations (blocks are always logged)`,
    },
  ] as const;
  readonly egressListRows = [
    {
      key: 'deny_hosts',
      title: $localize`:@@featureAgentConfig-fieldEgressDenyHosts:Denylist`,
      help: $localize`:@@featureAgentConfig-fieldEgressDenyHostsHelp:Hosts (incl. subdomains), IPs or CIDRs, one per line. Always wins.`,
    },
    {
      key: 'allow_hosts',
      title: $localize`:@@featureAgentConfig-fieldEgressAllowHosts:Allowlist`,
      help: $localize`:@@featureAgentConfig-fieldEgressAllowHostsHelp:If set, only these are reachable. Same syntax as the denylist.`,
    },
    {
      key: 'deny_url_patterns',
      title: $localize`:@@featureAgentConfig-fieldEgressDenyUrlPatterns:Blocked plain-HTTP URL patterns`,
      help: $localize`:@@featureAgentConfig-fieldEgressDenyUrlPatternsHelp:Regexes for http:// URLs (HTTPS paths are hidden), one per line`,
    },
  ] as const;
  readonly egressNetworkProtocols = EGRESS_NETWORK_PROTOCOLS;
  readonly messageFilterActions = MESSAGE_FILTER_ACTIONS;
  readonly messageFilterDirections = MESSAGE_FILTER_DIRECTIONS;
  readonly policyLayerSource = computed(() => editorLayerSource(this.layer()));
  /** Composed draft (config + overrides) of this layer, used by the policy testers. */
  readonly composedDraft = computed(() => composeLayerOverlay(this.config(), this.overrides()));
  readonly draftEgress = computed(() => draftEgressPolicy(this.platformPolicy(), this.layer(), this.composedDraft()));
  readonly egressTestResult = computed(() => testEgressDestination(this.draftEgress(), this.egressTestInput()));
  readonly draftMessageFilters = computed(() =>
    draftMessageFilterRules(this.platformPolicy(), this.layer(), this.composedDraft()),
  );
  readonly inheritedMessageFilters = computed(() =>
    this.draftMessageFilters().filter((rule) => rule.source !== this.policyLayerSource()),
  );
  readonly messageFilterRuleEntries = computed(() => this.ruleEntries('message_filters'));
  readonly egressNetworkRuleEntries = computed(() => this.ruleEntries('egress.network_allow'));
  readonly messageFilterTestResult = computed(() => {
    const message = this.messageFilterTestInput();

    return message ? testMessageFilters(this.draftMessageFilters(), message, this.messageFilterTestDirection()) : null;
  });
  /** Draft password values for layer secrets (network + provider credentials). Never prefilled from API. */
  readonly secretDrafts = signal<Record<string, string>>({});
  /** Secret keys marked for removal on save (empty draft while key was previously set). */
  readonly clearSecretKeys = signal<Set<string>>(new Set());
  /** Serialized editor state after last load/save - used for unsaved drift detection. */
  readonly baselineSnapshot = signal('');
  /** Config object captured with the baseline (for per-field dirty checks). */
  readonly baselineConfig = signal<JsonObject>({});
  /** Overrides object captured with the baseline. */
  readonly baselineOverrides = signal<JsonObject>({});
  /** Locks captured with the baseline. */
  readonly baselineLocks = signal<string[]>([]);
  readonly canManageLocks = computed(() => this.layer() !== 'agent');
  readonly draftBuiltinProviderId = signal('');
  readonly draftCustomProviderId = signal('');
  readonly draftAllowModelProviderId = signal('');
  readonly draftAllowModelId = signal('');
  readonly draftDenyModelProviderId = signal('');
  readonly draftDenyModelId = signal('');
  readonly draftDefaultModelProviderId = signal('');
  readonly draftDefaultModelId = signal('');
  readonly draftProviderEnvName = signal('');
  readonly credentialEnvListLabel = $localize`:@@featureAgentConfig-credentialEnvListLabel:Credentials`;
  readonly credentialEnvEmptyText = $localize`:@@featureAgentConfig-credentialEnvEmpty:No credentials yet.`;
  readonly credentialEnvNameAria = $localize`:@@featureAgentConfig-credentialEnvNameAria:Variable name`;
  readonly mcpSecretEnvListLabel = $localize`:@@featureAgentConfig-mcpSecretEnvListLabel:Secret environment variables`;
  readonly mcpSecretEnvEmptyText = $localize`:@@featureAgentConfig-mcpSecretEnvEmpty:No secret variables yet.`;
  readonly mcpSecretHeaderListLabel = $localize`:@@featureAgentConfig-mcpSecretHeaderListLabel:Secret headers`;
  readonly mcpSecretHeaderEmptyText = $localize`:@@featureAgentConfig-mcpSecretHeaderEmpty:No secret headers yet.`;
  readonly secretHeaderNameAria = $localize`:@@featureAgentConfig-secretHeaderNameAria:Header name`;
  /** Rows of the secret key list editors are named after their key. */
  readonly secretKeyItemLabel = (secretKey: string): string => secretKey;
  /** Last list instance per secret key list: list editors track `[items]` by reference. */
  private readonly stableSecretKeyLists = new Map<string, string[]>();
  readonly providerMapExpandedKey = signal<string | null>(null);
  private readonly providerCatalogCache = signal(new Map<string, OpencodeBuiltinProvider>());
  /** Providers loaded on demand (config references + typeahead picks). */
  readonly builtinProvidersCatalog = computed(() =>
    [...this.providerCatalogCache().values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  );
  /** Shared OpenSearch-backed provider catalog search (all provider typeaheads). */
  private readonly providerSearchRequest$ = new Subject<string>();
  private readonly providerSearchActiveTarget = signal<
    'override' | 'enabled' | 'disabled' | 'allowModel' | 'denyModel' | null
  >(null);
  private readonly providerSearchLoading = signal(false);
  readonly providerSearchResults = signal<readonly OpencodeBuiltinProvider[]>([]);
  readonly providerTypeaheadQuery = signal('');
  readonly providerTypeaheadOpen = signal(false);
  readonly providerTypeaheadLoading = computed(
    () => this.providerSearchLoading() && this.providerSearchActiveTarget() === 'override',
  );
  readonly filteredProviderTypeaheadResults = computed(() => {
    const used = new Set(this.providerEntries().map((entry) => entry.key));

    return this.providerSearchResults().filter((provider) => !used.has(provider.id));
  });
  readonly enabledProviderTypeaheadQuery = signal('');
  readonly enabledProviderTypeaheadOpen = signal(false);
  readonly enabledProviderTypeaheadLoading = computed(
    () => this.providerSearchLoading() && this.providerSearchActiveTarget() === 'enabled',
  );
  readonly filteredEnabledProviderTypeaheadResults = computed(() =>
    unusedBuiltinProviders(this.providerSearchResults(), this.stringListItems('enabled_providers')),
  );
  readonly disabledProviderTypeaheadQuery = signal('');
  readonly disabledProviderTypeaheadOpen = signal(false);
  readonly disabledProviderTypeaheadLoading = computed(
    () => this.providerSearchLoading() && this.providerSearchActiveTarget() === 'disabled',
  );
  readonly filteredDisabledProviderTypeaheadResults = computed(() =>
    unusedBuiltinProviders(this.providerSearchResults(), this.stringListItems('disabled_providers')),
  );
  readonly allowModelProviderTypeaheadQuery = signal('');
  readonly allowModelProviderTypeaheadOpen = signal(false);
  readonly allowModelProviderTypeaheadLoading = computed(
    () => this.providerSearchLoading() && this.providerSearchActiveTarget() === 'allowModel',
  );
  readonly filteredAllowModelProviderTypeaheadResults = computed(() =>
    providersForKnownModelPicker(
      this.providerSearchResults(),
      this.stringListItems('enabled_providers'),
      this.stringListItems('disabled_providers'),
      this.stringListItems('model_allow'),
    ),
  );
  readonly denyModelProviderTypeaheadQuery = signal('');
  readonly denyModelProviderTypeaheadOpen = signal(false);
  readonly denyModelProviderTypeaheadLoading = computed(
    () => this.providerSearchLoading() && this.providerSearchActiveTarget() === 'denyModel',
  );
  readonly filteredDenyModelProviderTypeaheadResults = computed(() =>
    providersForKnownModelPicker(
      this.providerSearchResults(),
      this.stringListItems('enabled_providers'),
      this.stringListItems('disabled_providers'),
      this.stringListItems('model_deny'),
    ),
  );
  readonly draftBuiltinMcpServerName = signal('');
  readonly draftCustomMcpServerId = signal('');
  readonly draftMcpSecretEnvName = signal('');
  readonly draftMcpSecretHeaderName = signal('');
  readonly mcpMapExpandedKey = signal<string | null>(null);
  /** Live OpenCode MCP statuses (Environment layer only). */
  readonly mcpRuntimeStatuses = signal<Record<string, OpencodeMcpServerStatusDto>>({});
  readonly mcpRuntimeStatusLoading = signal(false);
  readonly mcpRuntimeStatusError = signal<string | null>(null);
  readonly mcpAuthBusyKey = signal<string | null>(null);
  readonly mcpAuthError = signal<string | null>(null);
  /** Whether the saved configuration reached the Environment's worker (`sync` of the Environment GET/PUT). */
  readonly configSyncStatus = signal<'pending' | 'synced' | 'failed' | null>(null);
  /**
   * MCP authorization runs against the configuration applied on the worker: locked while it is saved or applied
   * (the backend refuses it with 409 meanwhile).
   */
  readonly mcpConfigApplying = computed(() => this.saving() || this.configSyncStatus() === 'pending');
  /** MCP server whose authorization was started here (offers pasting the authorization response). */
  readonly mcpAuthPasteKey = signal<string | null>(null);
  readonly mcpAuthPasteValue = signal('');
  readonly mcpAuthPasteBusy = signal(false);
  readonly mcpAuthApplyingLabel = $localize`:@@featureAgentConfig-mcpAuthApplying:Applying the configuration. Authentication is available once it is done.`;
  readonly mcpAuthPasteHint = $localize`:@@featureAgentConfig-mcpAuthPasteHint:Did the sign-in end on a page that could not be loaded? Paste the full address of that page to complete the authentication.`;
  readonly mcpAuthPastePlaceholder = $localize`:@@featureAgentConfig-mcpAuthPastePlaceholder:Address of the page the sign-in ended on`;
  readonly mcpAuthPasteSubmitLabel = $localize`:@@featureAgentConfig-mcpAuthPasteSubmit:Complete authentication`;
  private configSyncPollHandle: number | null = null;
  readonly showMcpRuntimeAuth = computed(() => this.layer() === 'agent');
  private readonly mcpServerCatalogCache = signal(new Map<string, OpencodeBuiltinMcpServer>());
  /** MCP registry rows loaded on demand (config references + typeahead picks). */
  readonly builtinMcpServersCatalog = computed(() =>
    [...this.mcpServerCatalogCache().values()].sort(
      (a, b) => a.title.localeCompare(b.title) || a.name.localeCompare(b.name),
    ),
  );
  readonly mcpTypeaheadQuery = signal('');
  readonly mcpTypeaheadOpen = signal(false);
  readonly allowMcpTypeaheadQuery = signal('');
  readonly allowMcpTypeaheadOpen = signal(false);
  readonly denyMcpTypeaheadQuery = signal('');
  readonly denyMcpTypeaheadOpen = signal(false);
  private readonly mcpSearchActiveTarget = signal<'servers' | 'allow' | 'deny' | null>(null);
  private readonly mcpSearchLoading = signal(false);
  readonly mcpSearchResults = signal<readonly OpencodeBuiltinMcpServer[]>([]);
  readonly mcpTypeaheadLoading = computed(() => this.mcpSearchLoading() && this.mcpSearchActiveTarget() === 'servers');
  readonly allowMcpTypeaheadLoading = computed(
    () => this.mcpSearchLoading() && this.mcpSearchActiveTarget() === 'allow',
  );
  readonly denyMcpTypeaheadLoading = computed(() => this.mcpSearchLoading() && this.mcpSearchActiveTarget() === 'deny');
  readonly filteredMcpTypeaheadResults = computed(() => {
    const scoped = filterBuiltinMcpServersByAllowDeny(
      this.mcpSearchResults(),
      this.stringListItems('mcp_allow'),
      this.stringListItems('mcp_deny'),
    );
    const usedKeys = this.mcpServerEntries().map((entry) => entry.key);
    const usedRegistryNames = usedKeys
      .map((key) => this.catalogMcpServerForConfigKey(key)?.name)
      .filter((name): name is string => !!name);

    return unusedBuiltinMcpServers(scoped, [...usedKeys, ...usedRegistryNames]);
  });
  readonly filteredAllowMcpTypeaheadResults = computed(() =>
    unusedBuiltinMcpServers(this.mcpSearchResults(), this.stringListItems('mcp_allow')),
  );
  readonly filteredDenyMcpTypeaheadResults = computed(() =>
    unusedBuiltinMcpServers(this.mcpSearchResults(), this.stringListItems('mcp_deny')),
  );
  readonly customMcpAllowed = computed(() =>
    isCustomMcpAllowed(this.stringListItems('mcp_allow'), this.stringListItems('mcp_deny')),
  );
  readonly customMcpAllowDenyToken = CUSTOM_MCP_ALLOW_DENY_TOKEN;
  private readonly mcpSearchRequest$ = new Subject<string>();
  /** Entries auto-removed by allow/deny so they can be restored when lists change again. */
  private readonly mcpAllowDenyRemovalStash = signal(new Map<string, JsonObject>());
  private readonly providerAllowDenyRemovalStash = signal(new Map<string, JsonObject>());
  /** Inherited map keys auto-disabled by allow/deny (cleared when lists allow them again). */
  private readonly mcpAllowDenyAutoDisabledKeys = signal(new Set<string>());
  private readonly providerAllowDenyAutoDisabledKeys = signal(new Set<string>());

  readonly modeToggleTitle = computed(() =>
    this.mode() === 'structured'
      ? $localize`:@@featureAgentConfig-switchToRaw:Switch to raw JSON`
      : $localize`:@@featureAgentConfig-switchToStructured:Switch to structured editor`,
  );
  readonly shareOptions = SHARE_OPTIONS;
  readonly defaultOptionLabel = agentConfigDefaultOptionLabel();
  readonly shareLabel = agentConfigShareLabel;
  readonly updateLabel = agentConfigUpdateLabel;
  readonly agentModeLabel = agentConfigAgentModeLabel;
  readonly updateOptions = UPDATE_OPTIONS;
  readonly agentModes = AGENT_MODES;
  readonly mcpTypes = MCP_TYPES;
  readonly websearchProviders = WEBSEARCH_PROVIDERS;
  readonly permissionEffects = PERMISSION_EFFECTS;
  readonly policyEffects = POLICY_EFFECTS;
  readonly policyActions = POLICY_ACTIONS;
  readonly customProviderSelectValue = CUSTOM_PROVIDER_SELECT_VALUE;
  readonly customMcpSelectValue = CUSTOM_MCP_SELECT_VALUE;
  /** Global admin page has no higher layers; workspace/agent show merged effective JSON. */
  readonly showAccumulatedConfig = computed(() => this.layer() !== 'global');
  readonly effectiveJson = computed(() => JSON.stringify(this.effective(), null, 2));

  readonly showSave = computed(() => this.presentation() === 'modal');
  readonly canSave = computed(
    () => !this.loading() && !this.saving() && !this.rawError() && !this.overridesError() && this.isDirty(),
  );
  readonly isDirty = computed(() => {
    if (this.loading()) {
      return false;
    }

    const baseline = this.baselineSnapshot();

    if (!baseline) {
      return false;
    }

    return this.currentSnapshot() !== baseline;
  });

  readonly providerEntries = computed(() => this.mapEntries('providers', '/providers'));
  readonly isCustomProviderMode = computed(() => this.draftBuiltinProviderId() === CUSTOM_PROVIDER_SELECT_VALUE);
  /** OpenCode never offers deprecated (or alpha) models, so the allowlist picker leaves them out. */
  readonly unusedAllowModelOptions = computed(() =>
    unusedBuiltinModelsForProvider(
      this.builtinProvidersCatalog(),
      this.draftAllowModelProviderId(),
      this.stringListItems('model_allow'),
      { offeredOnly: true },
    ),
  );
  /**
   * Allowlist entries OpenCode will not offer: deprecated / alpha per the catalog, plus refs the environment's
   * OpenCode reported as missing after the last sync (environment layer).
   */
  readonly unavailableAllowModels = computed(() => {
    const fromCatalog: Array<{ ref: string; reason: OpencodeUnavailableModelReason | 'notOffered' }> =
      unavailableModelRefs(this.builtinProvidersCatalog(), this.stringListItems('model_allow'));
    const known = new Set(fromCatalog.map((entry) => entry.ref));

    for (const ref of this.syncUnavailableModels()) {
      if (!known.has(ref)) {
        known.add(ref);
        fromCatalog.push({ ref, reason: 'notOffered' });
      }
    }

    return fromCatalog;
  });
  readonly unusedDenyModelOptions = computed(() =>
    unusedBuiltinModelsForProvider(
      this.builtinProvidersCatalog(),
      this.draftDenyModelProviderId(),
      this.stringListItems('model_deny'),
    ),
  );
  readonly allowModelUsesCatalogSelect = computed(() => this.unusedAllowModelOptions().length > 0);
  readonly denyModelUsesCatalogSelect = computed(() => this.unusedDenyModelOptions().length > 0);
  readonly allowModelSelectedProvider = computed(() =>
    getBuiltinProvider(this.builtinProvidersCatalog(), this.draftAllowModelProviderId()),
  );
  readonly denyModelSelectedProvider = computed(() =>
    getBuiltinProvider(this.builtinProvidersCatalog(), this.draftDenyModelProviderId()),
  );
  readonly defaultModelProviderOptions = computed(() => {
    const scoped = filterBuiltinProvidersByAllowDeny(
      this.builtinProvidersCatalog(),
      this.stringListItems('enabled_providers'),
      this.stringListItems('disabled_providers'),
    );
    const draftId = this.draftDefaultModelProviderId().trim();

    if (!draftId || scoped.some((provider) => provider.id === draftId)) {
      return scoped;
    }

    const extra = getBuiltinProvider(this.builtinProvidersCatalog(), draftId);

    return extra ? [extra, ...scoped] : scoped;
  });
  readonly defaultModelOptions = computed(() => {
    const provider = getBuiltinProvider(this.builtinProvidersCatalog(), this.draftDefaultModelProviderId());
    const current = this.draftDefaultModelId().trim();

    // Keep the configured model selectable even when OpenCode no longer offers it.
    return (provider?.models ?? []).filter((model) => model.id === current || modelUnavailableReason(model) === null);
  });
  readonly defaultModelUsesCatalogSelect = computed(() => this.defaultModelOptions().length > 0);
  readonly defaultModelUsesPicker = computed(() => {
    const catalog = this.builtinProvidersCatalog();

    if (catalog.length === 0) {
      return false;
    }

    const draftId = this.draftDefaultModelProviderId().trim();

    if (!draftId) {
      return true;
    }

    return !!getBuiltinProvider(catalog, draftId);
  });
  readonly mcpServerEntries = computed(() =>
    this.mapEntries('mcp.servers', '/mcp/servers').map((entry) => {
      if (!this.showMcpRuntimeAuth()) {
        return entry;
      }

      const status = this.mcpRuntimeStatusFor(entry.key);
      const badge = this.mcpRuntimeStatusBadge(status?.status);

      if (!badge) {
        return entry;
      }

      return { ...entry, badges: [badge] };
    }),
  );
  readonly isCustomMcpMode = computed(() => this.draftBuiltinMcpServerName() === CUSTOM_MCP_SELECT_VALUE);
  readonly commandEntries = computed(() => this.mapEntries('commands', '/commands'));
  readonly agentEntries = computed(() => this.mapEntries('agents', '/agents'));
  /** Command `agent` suggestions: the agents this config defines (the runtime list comes from `commandAgentLoader`). */
  readonly commandAgentOptions = computed<ReferenceComboboxOption[]>(() =>
    this.agentEntries()
      .filter((entry) => !entry.deleted)
      .map((entry) => ({ value: entry.key, detail: this.configAgentLabel })),
  );
  /** Agent layer: the environment's runtime agents (built-in + configured), scoped to that environment. */
  readonly commandAgentLoader = computed<ReferenceComboboxLoader | null>(() => {
    const clientId = this.clientId();
    const agentId = this.agentId();

    if (this.layer() !== 'agent' || !clientId || !agentId) {
      return null;
    }

    return buildCommandAgentLoader(this.opencodeConfigService, clientId, agentId, this.builtInAgentLabel);
  });
  /** Providers for the per-entry model pickers (same scope as the default model). */
  readonly entryModelProviders = computed(() =>
    filterBuiltinProvidersByAllowDeny(
      this.builtinProvidersCatalog(),
      this.stringListItems('enabled_providers'),
      this.stringListItems('disabled_providers'),
    ),
  );
  readonly configAgentLabel = $localize`:@@featureAgentConfig-commandAgentFromConfig:Defined in this configuration`;
  readonly builtInAgentLabel = $localize`:@@featureAgentConfig-commandAgentBuiltIn:Built-in agent`;
  readonly commandAgentPlaceholder = $localize`:@@featureAgentConfig-commandAgentPlaceholder:Search agents or type a name`;
  readonly commandAgentEmpty = $localize`:@@featureAgentConfig-commandAgentEmpty:No agents found.`;
  readonly referenceEntries = computed(() => this.mapEntries('references', '/references'));
  readonly formatterEntries = computed(() => this.mapEntries('formatter', '/formatter'));
  readonly permissionRules = computed(() => this.ruleEntries('permissions'));
  readonly policyRules = computed(() => this.ruleEntries('experimental.policies'));
  readonly pluginEntries = computed(() => this.readPlugins());
  readonly skillEntries = computed(() => this.pathListEntries('skills', '/skills'));
  readonly instructionEntries = computed(() => this.pathListEntries('instructions', '/instructions'));
  readonly websearchEnabled = computed(() => {
    const value = this.getDisplayPath('websearch');

    return value !== false && value !== undefined;
  });
  readonly formatterEnabled = computed(() => {
    const value = this.getDisplayPath('formatter');

    return value !== false;
  });

  constructor() {
    this.providerSearchRequest$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap(() => this.providerSearchLoading.set(true)),
        switchMap((query) => {
          const term = query.trim();

          if (!term) {
            return of({ providers: [] as OpencodeBuiltinProvider[], total: 0, limit: 20, offset: 0 });
          }

          return this.opencodeConfigService
            .listProviders({ search: term, limit: 20 })
            .pipe(catchError(() => of({ providers: [] as OpencodeBuiltinProvider[], total: 0, limit: 20, offset: 0 })));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        const providers = (response.providers ?? []).map((provider) => this.normalizeCatalogProvider(provider));

        for (const provider of providers) {
          this.cacheProvider(provider);
        }

        this.providerSearchResults.set(providers);
        this.providerSearchLoading.set(false);
        this.syncActiveProviderTypeaheadOpen();
      });

    this.mcpSearchRequest$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap(() => this.mcpSearchLoading.set(true)),
        switchMap((query) => {
          const term = query.trim();

          if (!term) {
            return of({ servers: [] as OpencodeBuiltinMcpServer[], total: 0, limit: 20, offset: 0 });
          }

          return this.opencodeConfigService
            .listMcpServers({ search: term, limit: 20 })
            .pipe(catchError(() => of({ servers: [] as OpencodeBuiltinMcpServer[], total: 0, limit: 20, offset: 0 })));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        const servers = (response.servers ?? []).map((server) => this.normalizeCatalogMcpServer(server));

        for (const server of servers) {
          this.cacheMcpServer(server);
        }

        this.mcpSearchResults.set(servers);
        this.mcpSearchLoading.set(false);
        this.syncActiveMcpTypeaheadOpen();
      });
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.stopConfigSyncPoll());
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);
    this.baselineSnapshot.set('');
    this.baselineConfig.set({});

    this.loadRequest()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (config) => {
          this.applyDto(config);
          this.hydrateCatalogEntriesFromConfig();
        },
        error: (err: { message?: string }) => {
          this.error.set(err.message ?? $localize`:@@featureAgentConfig-loadFailed:Failed to load configuration`);
          this.loading.set(false);
        },
      });
  }

  onProviderTypeaheadQueryChange(value: string): void {
    this.providerTypeaheadQuery.set(value);
    this.applyProviderSearchQuery(value, 'override');
  }

  onProviderTypeaheadOpenChange(open: boolean): void {
    this.providerTypeaheadOpen.set(open && this.filteredProviderTypeaheadResults().length > 0);
  }

  pickProviderTypeahead(provider: OpencodeBuiltinProvider, event: Event): void {
    event.preventDefault();
    this.cacheProvider(provider);
    this.draftBuiltinProviderId.set(provider.id);
    this.clearProviderTypeahead('override');
    this.addBuiltinProvider();
  }

  startCustomProviderMode(): void {
    if (this.isCustomProviderMode()) {
      this.draftBuiltinProviderId.set('');
      this.draftCustomProviderId.set('');

      return;
    }

    this.draftBuiltinProviderId.set(CUSTOM_PROVIDER_SELECT_VALUE);
    this.draftCustomProviderId.set('');
    this.clearProviderTypeahead('override');
  }

  onEnabledProviderTypeaheadQueryChange(value: string): void {
    this.enabledProviderTypeaheadQuery.set(value);
    this.applyProviderSearchQuery(value, 'enabled');
  }

  onEnabledProviderTypeaheadOpenChange(open: boolean): void {
    this.enabledProviderTypeaheadOpen.set(open && this.filteredEnabledProviderTypeaheadResults().length > 0);
  }

  pickEnabledProviderTypeahead(provider: OpencodeBuiltinProvider, event: Event): void {
    event.preventDefault();
    this.cacheProvider(provider);
    this.appendKnownProviderToList('enabled_providers', provider.id);
    this.clearProviderTypeahead('enabled');
  }

  onDisabledProviderTypeaheadQueryChange(value: string): void {
    this.disabledProviderTypeaheadQuery.set(value);
    this.applyProviderSearchQuery(value, 'disabled');
  }

  onDisabledProviderTypeaheadOpenChange(open: boolean): void {
    this.disabledProviderTypeaheadOpen.set(open && this.filteredDisabledProviderTypeaheadResults().length > 0);
  }

  pickDisabledProviderTypeahead(provider: OpencodeBuiltinProvider, event: Event): void {
    event.preventDefault();
    this.cacheProvider(provider);
    this.appendKnownProviderToList('disabled_providers', provider.id);
    this.clearProviderTypeahead('disabled');
  }

  onAllowModelProviderTypeaheadQueryChange(value: string): void {
    this.allowModelProviderTypeaheadQuery.set(value);
    this.applyProviderSearchQuery(value, 'allowModel');
  }

  onAllowModelProviderTypeaheadOpenChange(open: boolean): void {
    this.allowModelProviderTypeaheadOpen.set(open && this.filteredAllowModelProviderTypeaheadResults().length > 0);
  }

  pickAllowModelProviderTypeahead(provider: OpencodeBuiltinProvider, event: Event): void {
    event.preventDefault();
    this.cacheProvider(provider);
    this.draftAllowModelProviderId.set(provider.id);
    this.draftAllowModelId.set('');
    this.clearProviderTypeahead('allowModel');
  }

  clearAllowModelProviderSelection(): void {
    this.draftAllowModelProviderId.set('');
    this.draftAllowModelId.set('');
  }

  onDenyModelProviderTypeaheadQueryChange(value: string): void {
    this.denyModelProviderTypeaheadQuery.set(value);
    this.applyProviderSearchQuery(value, 'denyModel');
  }

  onDenyModelProviderTypeaheadOpenChange(open: boolean): void {
    this.denyModelProviderTypeaheadOpen.set(open && this.filteredDenyModelProviderTypeaheadResults().length > 0);
  }

  pickDenyModelProviderTypeahead(provider: OpencodeBuiltinProvider, event: Event): void {
    event.preventDefault();
    this.cacheProvider(provider);
    this.draftDenyModelProviderId.set(provider.id);
    this.draftDenyModelId.set('');
    this.clearProviderTypeahead('denyModel');
  }

  clearDenyModelProviderSelection(): void {
    this.draftDenyModelProviderId.set('');
    this.draftDenyModelId.set('');
  }

  private applyProviderSearchQuery(
    value: string,
    target: 'override' | 'enabled' | 'disabled' | 'allowModel' | 'denyModel',
  ): void {
    const term = value.trim();

    this.providerSearchActiveTarget.set(target);
    this.closeInactiveProviderTypeaheads(target);

    if (term.length > 0) {
      this.setProviderTypeaheadOpen(target, false);
      this.providerSearchLoading.set(true);
      this.providerSearchResults.set([]);
      this.providerSearchRequest$.next(term);
    } else {
      this.setProviderTypeaheadOpen(target, false);
      this.providerSearchLoading.set(false);
      this.providerSearchResults.set([]);
      this.providerSearchRequest$.next('');
    }
  }

  private syncActiveProviderTypeaheadOpen(): void {
    const target = this.providerSearchActiveTarget();

    if (!target) {
      return;
    }

    const hasQuery = this.providerTypeaheadQueryFor(target).trim().length > 0;

    this.setProviderTypeaheadOpen(target, hasQuery && this.filteredProviderTypeaheadResultsFor(target).length > 0);
  }

  private providerTypeaheadQueryFor(target: 'override' | 'enabled' | 'disabled' | 'allowModel' | 'denyModel'): string {
    switch (target) {
      case 'override':
        return this.providerTypeaheadQuery();
      case 'enabled':
        return this.enabledProviderTypeaheadQuery();
      case 'disabled':
        return this.disabledProviderTypeaheadQuery();
      case 'allowModel':
        return this.allowModelProviderTypeaheadQuery();
      case 'denyModel':
        return this.denyModelProviderTypeaheadQuery();
    }
  }

  private filteredProviderTypeaheadResultsFor(
    target: 'override' | 'enabled' | 'disabled' | 'allowModel' | 'denyModel',
  ): readonly OpencodeBuiltinProvider[] {
    switch (target) {
      case 'override':
        return this.filteredProviderTypeaheadResults();
      case 'enabled':
        return this.filteredEnabledProviderTypeaheadResults();
      case 'disabled':
        return this.filteredDisabledProviderTypeaheadResults();
      case 'allowModel':
        return this.filteredAllowModelProviderTypeaheadResults();
      case 'denyModel':
        return this.filteredDenyModelProviderTypeaheadResults();
    }
  }

  private setProviderTypeaheadOpen(
    target: 'override' | 'enabled' | 'disabled' | 'allowModel' | 'denyModel',
    open: boolean,
  ): void {
    switch (target) {
      case 'override':
        this.providerTypeaheadOpen.set(open);
        break;
      case 'enabled':
        this.enabledProviderTypeaheadOpen.set(open);
        break;
      case 'disabled':
        this.disabledProviderTypeaheadOpen.set(open);
        break;
      case 'allowModel':
        this.allowModelProviderTypeaheadOpen.set(open);
        break;
      case 'denyModel':
        this.denyModelProviderTypeaheadOpen.set(open);
        break;
    }
  }

  private closeInactiveProviderTypeaheads(
    active: 'override' | 'enabled' | 'disabled' | 'allowModel' | 'denyModel',
  ): void {
    for (const target of ['override', 'enabled', 'disabled', 'allowModel', 'denyModel'] as const) {
      if (target !== active) {
        this.setProviderTypeaheadOpen(target, false);
      }
    }
  }

  private clearProviderTypeahead(target: 'override' | 'enabled' | 'disabled' | 'allowModel' | 'denyModel'): void {
    switch (target) {
      case 'override':
        this.providerTypeaheadQuery.set('');
        this.providerTypeaheadOpen.set(false);
        break;
      case 'enabled':
        this.enabledProviderTypeaheadQuery.set('');
        this.enabledProviderTypeaheadOpen.set(false);
        break;
      case 'disabled':
        this.disabledProviderTypeaheadQuery.set('');
        this.disabledProviderTypeaheadOpen.set(false);
        break;
      case 'allowModel':
        this.allowModelProviderTypeaheadQuery.set('');
        this.allowModelProviderTypeaheadOpen.set(false);
        break;
      case 'denyModel':
        this.denyModelProviderTypeaheadQuery.set('');
        this.denyModelProviderTypeaheadOpen.set(false);
        break;
    }

    if (this.providerSearchActiveTarget() === target) {
      this.providerSearchActiveTarget.set(null);
    }

    this.providerSearchResults.set([]);
    this.providerSearchLoading.set(false);
  }

  onMcpTypeaheadQueryChange(value: string): void {
    this.mcpTypeaheadQuery.set(value);
    this.applyMcpSearchQuery(value, 'servers');
  }

  onMcpTypeaheadOpenChange(open: boolean): void {
    this.mcpTypeaheadOpen.set(open && this.filteredMcpTypeaheadResults().length > 0);
  }

  pickMcpTypeahead(server: OpencodeBuiltinMcpServer, event: Event): void {
    event.preventDefault();
    this.cacheMcpServer(server);
    this.draftBuiltinMcpServerName.set(server.name);
    this.clearMcpTypeahead('servers');
    this.addBuiltinMcpServer();
  }

  onAllowMcpTypeaheadQueryChange(value: string): void {
    this.allowMcpTypeaheadQuery.set(value);
    this.applyMcpSearchQuery(value, 'allow');
  }

  onAllowMcpTypeaheadOpenChange(open: boolean): void {
    this.allowMcpTypeaheadOpen.set(open && this.filteredAllowMcpTypeaheadResults().length > 0);
  }

  pickAllowMcpTypeahead(server: OpencodeBuiltinMcpServer, event: Event): void {
    event.preventDefault();
    this.cacheMcpServer(server);
    this.appendKnownMcpToList('mcp_allow', server.name);
    this.clearMcpTypeahead('allow');
  }

  onDenyMcpTypeaheadQueryChange(value: string): void {
    this.denyMcpTypeaheadQuery.set(value);
    this.applyMcpSearchQuery(value, 'deny');
  }

  onDenyMcpTypeaheadOpenChange(open: boolean): void {
    this.denyMcpTypeaheadOpen.set(open && this.filteredDenyMcpTypeaheadResults().length > 0);
  }

  pickDenyMcpTypeahead(server: OpencodeBuiltinMcpServer, event: Event): void {
    event.preventDefault();
    this.cacheMcpServer(server);
    this.appendKnownMcpToList('mcp_deny', server.name);
    this.clearMcpTypeahead('deny');
  }

  appendCustomMcpAllowDenyToken(path: 'mcp_allow' | 'mcp_deny'): void {
    this.appendKnownMcpToList(path, CUSTOM_MCP_ALLOW_DENY_TOKEN);
  }

  startCustomMcpMode(): void {
    if (!this.customMcpAllowed() || this.isLocked('/mcp/servers')) {
      return;
    }

    if (this.isCustomMcpMode()) {
      this.draftBuiltinMcpServerName.set('');
      this.draftCustomMcpServerId.set('');

      return;
    }

    this.draftBuiltinMcpServerName.set(CUSTOM_MCP_SELECT_VALUE);
    this.draftCustomMcpServerId.set('');
    this.clearMcpTypeahead('servers');
  }

  private applyMcpSearchQuery(value: string, target: 'servers' | 'allow' | 'deny'): void {
    const term = value.trim();

    this.mcpSearchActiveTarget.set(target);
    this.closeInactiveMcpTypeaheads(target);

    if (term.length > 0) {
      this.setMcpTypeaheadOpen(target, false);
      this.mcpSearchLoading.set(true);
      this.mcpSearchResults.set([]);
      this.mcpSearchRequest$.next(term);
    } else {
      this.setMcpTypeaheadOpen(target, false);
      this.mcpSearchLoading.set(false);
      this.mcpSearchResults.set([]);
      this.mcpSearchRequest$.next('');
    }
  }

  private syncActiveMcpTypeaheadOpen(): void {
    const target = this.mcpSearchActiveTarget();

    if (!target) {
      return;
    }

    const hasQuery = this.mcpTypeaheadQueryFor(target).trim().length > 0;

    this.setMcpTypeaheadOpen(target, hasQuery && this.filteredMcpTypeaheadResultsFor(target).length > 0);
  }

  private mcpTypeaheadQueryFor(target: 'servers' | 'allow' | 'deny'): string {
    switch (target) {
      case 'servers':
        return this.mcpTypeaheadQuery();
      case 'allow':
        return this.allowMcpTypeaheadQuery();
      case 'deny':
        return this.denyMcpTypeaheadQuery();
    }
  }

  private filteredMcpTypeaheadResultsFor(target: 'servers' | 'allow' | 'deny'): readonly OpencodeBuiltinMcpServer[] {
    switch (target) {
      case 'servers':
        return this.filteredMcpTypeaheadResults();
      case 'allow':
        return this.filteredAllowMcpTypeaheadResults();
      case 'deny':
        return this.filteredDenyMcpTypeaheadResults();
    }
  }

  private setMcpTypeaheadOpen(target: 'servers' | 'allow' | 'deny', open: boolean): void {
    switch (target) {
      case 'servers':
        this.mcpTypeaheadOpen.set(open);
        break;
      case 'allow':
        this.allowMcpTypeaheadOpen.set(open);
        break;
      case 'deny':
        this.denyMcpTypeaheadOpen.set(open);
        break;
    }
  }

  private closeInactiveMcpTypeaheads(active: 'servers' | 'allow' | 'deny'): void {
    for (const target of ['servers', 'allow', 'deny'] as const) {
      if (target !== active) {
        this.setMcpTypeaheadOpen(target, false);
      }
    }
  }

  private clearMcpTypeahead(target: 'servers' | 'allow' | 'deny'): void {
    switch (target) {
      case 'servers':
        this.mcpTypeaheadQuery.set('');
        this.mcpTypeaheadOpen.set(false);
        break;
      case 'allow':
        this.allowMcpTypeaheadQuery.set('');
        this.allowMcpTypeaheadOpen.set(false);
        break;
      case 'deny':
        this.denyMcpTypeaheadQuery.set('');
        this.denyMcpTypeaheadOpen.set(false);
        break;
    }

    if (this.mcpSearchActiveTarget() === target) {
      this.mcpSearchActiveTarget.set(null);
    }

    this.mcpSearchResults.set([]);
    this.mcpSearchLoading.set(false);
  }

  onModeChange(modeId: string | null): void {
    if (modeId === 'structured' || modeId === 'raw') {
      if (modeId === 'raw') {
        if (!this.commitOverrides()) {
          return;
        }

        this.rawJson.set(JSON.stringify(composeLayerOverlay(this.config(), this.overrides()), null, 2));
        this.validateRaw();
      } else if (this.mode() === 'raw') {
        if (this.commitRawToConfig()) {
          this.syncDefaultModelDraftsFromConfig();
        } else {
          return;
        }
      }

      this.mode.set(modeId);
    }
  }

  toggleMode(): void {
    this.onModeChange(this.mode() === 'structured' ? 'raw' : 'structured');
  }

  /** True when Advanced overrides differ from the saved baseline. */
  isOverridesDirty(): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    return !this.valuesEqual(this.baselineOverrides(), this.overrides());
  }

  /** True when `path` (dot path into config) differs from the saved baseline. */
  isConfigPathDirty(path: string): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    return !this.valuesEqual(this.readPath(this.baselineConfig(), path), this.getPath(path));
  }

  /** True when a map entry field differs from baseline. */
  isMapEntryFieldDirty(mapPath: string, key: string, field: string): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baselineMap = this.readPath(this.baselineConfig(), mapPath);
    const currentMap = this.getPath(mapPath);
    const baselineEntry = isPlainObject(baselineMap) ? baselineMap[key] : undefined;
    const currentEntry = isPlainObject(currentMap) ? currentMap[key] : undefined;
    const baselineValue = isPlainObject(baselineEntry) ? this.getNested(baselineEntry, field) : undefined;
    const currentValue = isPlainObject(currentEntry) ? this.getNested(currentEntry, field) : undefined;

    return !this.valuesEqual(baselineValue, currentValue);
  }

  /** True when an array rule field differs from baseline. */
  isRuleFieldDirty(arrayPath: string, index: number, field: string): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baselineArr = this.readPath(this.baselineConfig(), arrayPath);
    const currentArr = this.getPath(arrayPath);
    const baselineRule =
      Array.isArray(baselineArr) && isPlainObject(baselineArr[index]) ? (baselineArr[index] as JsonObject) : null;
    const currentRule =
      Array.isArray(currentArr) && isPlainObject(currentArr[index]) ? (currentArr[index] as JsonObject) : null;

    return !this.valuesEqual(baselineRule?.[field], currentRule?.[field]);
  }

  isSecretDirty(key: string): boolean {
    return (this.secretDrafts()[key]?.trim() ?? '') !== '' || this.clearSecretKeys().has(key);
  }

  isNetworkSecretDirty(key: string): boolean {
    return this.isSecretDirty(key);
  }

  isPluginPackageDirty(index: number): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baseline = this.readPath(this.baselineConfig(), 'plugins');
    const current = this.getPath('plugins');
    const baselinePkg = Array.isArray(baseline) ? this.pluginPackageName(baseline[index]) : undefined;
    const currentPkg = Array.isArray(current) ? this.pluginPackageName(current[index]) : undefined;

    return baselinePkg !== currentPkg;
  }

  isPluginOptionsDirty(index: number): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baseline = this.readPath(this.baselineConfig(), 'plugins');
    const current = this.getPath('plugins');
    const baselineOpts = Array.isArray(baseline) ? this.pluginOptionsObject(baseline[index]) : undefined;
    const currentOpts = Array.isArray(current) ? this.pluginOptionsObject(current[index]) : undefined;

    return !this.valuesEqual(baselineOpts, currentOpts);
  }

  isWebsearchEnabledDirty(): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baseline = this.readPath(this.baselineConfig(), 'websearch');
    const current = this.getPath('websearch');
    const baselineEnabled = baseline !== false && baseline !== undefined;
    const currentEnabled = current !== false && current !== undefined;

    return baselineEnabled !== currentEnabled;
  }

  isFormatterEnabledDirty(): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baseline = this.readPath(this.baselineConfig(), 'formatter');
    const current = this.getPath('formatter');

    return (baseline === false) !== (current === false);
  }

  onRawJsonChange(value: string): void {
    this.rawJson.set(value);
    this.validateRaw();
  }

  onOverridesJsonChange(value: string): void {
    this.overridesJson.set(value);
    this.validateOverrides();
  }

  isFullyLocked(): boolean {
    return (
      this.lockedPaths().length > 0 &&
      Object.keys(this.config()).length === 0 &&
      Object.keys(this.overrides()).length === 0
    );
  }

  /**
   * True when the control must be read-only: locked by a higher layer, or explicitly locked
   * on this Global/Workspace layer (authoring a lock freezes the value here too).
   */
  isLocked(pointer: string): boolean {
    if (isPathLocked(this.lockedPaths(), pointer)) {
      return true;
    }

    return this.canManageLocks() && isDraftLockActive(this.locks(), pointer);
  }

  /** True when this layer's draft locks include the pointer (or an expanded tab lock covering it). */
  isDraftLocked(pointer: string): boolean {
    return isDraftLockActive(this.locks(), pointer);
  }

  setDraftLock(pointer: string, locked: boolean): void {
    if (!this.canManageLocks()) {
      return;
    }

    const normalized = pointer.startsWith('/') ? pointer : `/${pointer}`;
    const current = new Set(this.locks());

    if (locked) {
      // Freeze the inherited/default value - discard local overlay edits for this path first.
      if (!isDraftLockActive([...current], normalized)) {
        this.resetLocalValuesForLock(normalized);
      }

      current.add(normalized);
    } else {
      current.delete(normalized);
    }

    this.locks.set(normalizeStoredLocks([...current]));
    this.rawJson.set(JSON.stringify(composeLayerOverlay(this.config(), this.overrides()), null, 2));
    this.overridesJson.set(JSON.stringify(this.overrides(), null, 2));
    this.syncDefaultModelDraftsFromConfig();
    this.validateRaw();
    this.validateOverrides();

    if (normalized === '/mcp_allow' || normalized === '/mcp_deny') {
      this.reconcileMcpServersWithAllowDeny();
    }

    if (normalized === '/enabled_providers' || normalized === '/disabled_providers') {
      this.reconcileProvidersWithAllowDeny();
      this.reconcileModelListsWithProviderAllowDeny();
      this.reconcileDefaultModelsWithAllowDeny();
    }

    if (normalized === '/model_allow' || normalized === '/model_deny') {
      this.reconcileDefaultModelsWithAllowDeny();
    }
  }

  toggleDraftLock(pointer: string): void {
    if (!this.canToggleLock(pointer)) {
      return;
    }

    this.setDraftLock(pointer, !this.isDraftLocked(pointer));
  }

  /** Locked by a higher layer's presence or explicit locks (not this layer's draft). */
  isParentLocked(pointer: string): boolean {
    return isPathLocked(this.lockedPaths(), pointer);
  }

  /** Show lock chrome on every controlled path (authors toggle; children display state only). */
  showLockControl(_pointer: string): boolean {
    return true;
  }

  /** Authors may toggle only locks they own - not parent-enforced locks. */
  canToggleLock(pointer: string): boolean {
    return this.canManageLocks() && !this.isParentLocked(pointer);
  }

  tabLockPath(tabId: AgentConfigTabId | string): string {
    return tabLockPointer(tabId);
  }

  /** Icon for the tab-bar lock action (always shown; read-only when not toggleable). */
  tabLockActionIcon(tabId: AgentConfigTabId | string): string | null {
    return this.tabLockActionPressed(tabId) ? 'lock-fill' : 'unlock';
  }

  tabLockActionPressed(tabId: AgentConfigTabId | string): boolean {
    return this.isTabLockedByParent(tabId) || this.isDraftLocked(this.tabLockPath(tabId));
  }

  tabLockActionLabel(tabId: AgentConfigTabId | string): string {
    if (!this.canToggleLock(this.tabLockPath(tabId))) {
      return this.tabLockActionPressed(tabId)
        ? $localize`:@@featureAgentConfig-lockedByHigherLayer:Locked by a higher layer`
        : $localize`:@@featureAgentConfig-unlockedInherited:Not locked by a higher layer`;
    }

    return this.isDraftLocked(this.tabLockPath(tabId))
      ? $localize`:@@featureAgentConfig-unlockTabAria:Unlock entire tab for lower layers`
      : $localize`:@@featureAgentConfig-lockTabAria:Lock entire tab for lower layers`;
  }

  tabLockActionTitle(tabId: AgentConfigTabId | string): string {
    return this.tabLockActionLabel(tabId);
  }

  onTabLockAction(tabId: AgentConfigTabId | string): void {
    this.toggleDraftLock(this.tabLockPath(tabId));
  }

  listLockAria(pointer: string): string {
    if (!this.canToggleLock(pointer)) {
      return this.listLockIconLocked(pointer)
        ? $localize`:@@featureAgentConfig-lockedByHigherLayer:Locked by a higher layer`
        : $localize`:@@featureAgentConfig-unlockedInherited:Not locked by a higher layer`;
    }

    return this.isDraftLocked(pointer)
      ? $localize`:@@featureAgentConfig-unlockList:Unlock list for lower layers`
      : $localize`:@@featureAgentConfig-lockList:Lock list for lower layers`;
  }

  listLockIconLocked(pointer: string): boolean {
    return this.isParentLocked(pointer) || this.isDraftLocked(pointer);
  }

  isTabLockedByParent(tabId: AgentConfigTabId | string): boolean {
    return computeTabLockedByParent(this.lockedPaths(), tabId);
  }

  /**
   * Lower layers hide rows locked by parents. Authors always see their own fields.
   */
  isRowVisible(pointer: string): boolean {
    return computeRowVisible(this.lockedPaths(), pointer);
  }

  isTabVisible(tabId: AgentConfigTabId | string): boolean {
    return computeTabVisible(this.layer(), this.lockedPaths(), tabId);
  }

  /** Section heading stays when at least one owned path is still visible. */
  sectionVisible(...pointers: string[]): boolean {
    return computeSectionVisible(this.lockedPaths(), ...pointers);
  }

  isSecretRowVisible(key: string): boolean {
    return this.isRowVisible(`/secrets/${key}`);
  }

  inheritedKeys(path: string): string[] {
    const normalized = path.startsWith('/') ? path : `/${path}`;

    return this.inheritedAdditive().find((entry) => entry.path === normalized)?.keys ?? [];
  }

  inheritedItems(path: string): unknown[] {
    const normalized = path.startsWith('/') ? path : `/${path}`;

    return this.inheritedAdditive().find((entry) => entry.path === normalized)?.items ?? [];
  }

  stringValue(path: string): string {
    const value = this.getDisplayPath(path);

    return typeof value === 'string' ? value : value == null ? '' : String(value);
  }

  booleanValue(path: string): boolean {
    return this.getDisplayPath(path) === true;
  }

  numberValue(path: string): number | null {
    const value = this.getDisplayPath(path);

    return typeof value === 'number' ? value : null;
  }

  stringListValue(path: string): string {
    return this.stringListItems(path).join('\n');
  }

  stringListItems(path: string): string[] {
    const value = this.getDisplayPath(path);

    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  }

  subtreeJson(path: string): string {
    const value = this.getDisplayPath(path);

    return value === undefined ? '' : JSON.stringify(value, null, 2);
  }

  setString(path: string, value: string): void {
    if (this.isLocked(`/${path.split('.')[0]}`) || this.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    this.patchPath(path, value.trim() === '' ? undefined : value);
  }

  setBoolean(path: string, value: boolean): void {
    if (this.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    this.patchPath(path, value);
  }

  setNumber(path: string, value: string): void {
    if (this.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    const trimmed = value.trim();

    this.patchPath(path, trimmed === '' ? undefined : Number(trimmed));
  }

  setStringList(path: string, value: string): void {
    if (this.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    const items = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    this.patchPath(path, items.length ? items : undefined);

    if (path === 'mcp_allow' || path === 'mcp_deny') {
      this.reconcileMcpServersWithAllowDeny();
    }

    if (path === 'enabled_providers' || path === 'disabled_providers') {
      this.reconcileProvidersWithAllowDeny();
      this.reconcileModelListsWithProviderAllowDeny();
      this.reconcileDefaultModelsWithAllowDeny();
    }

    if (path === 'model_allow' || path === 'model_deny') {
      this.reconcileDefaultModelsWithAllowDeny();
    }
  }

  setSubtreeJson(path: string, value: string): void {
    if (this.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    const trimmed = value.trim();

    if (!trimmed) {
      this.patchPath(path, undefined);

      return;
    }

    try {
      this.patchPath(path, JSON.parse(trimmed) as unknown);
      this.error.set(null);
    } catch {
      this.error.set($localize`:@@featureAgentConfig-invalidSubtreeJson:Invalid JSON in structured field`);
    }
  }

  setSecretDraft(key: string, value: string): void {
    this.secretDrafts.update((current) => ({ ...current, [key]: value }));
    this.clearSecretKeys.update((current) => {
      const next = new Set(current);

      if (value.trim() === '' && this.secretKeys().includes(key)) {
        next.add(key);
      } else {
        next.delete(key);
      }

      return next;
    });
  }

  setNetworkSecret(key: (typeof NETWORK_KEYS)[number], value: string): void {
    this.setSecretDraft(key, value);
  }

  secretSet(key: string): boolean {
    return this.secretKeys().includes(key);
  }

  networkSecretSet(key: string): boolean {
    return this.secretSet(key);
  }

  providerEnvKeys(providerId: string): string[] {
    const catalog = getBuiltinProvider(this.builtinProvidersCatalog(), providerId);

    if (catalog?.env.length) {
      return [...catalog.env];
    }

    const local = this.mapEntryStringListItems('providers', providerId, 'env');

    if (local.length) {
      return local;
    }

    const effectiveMap = this.getEffectiveMap('providers');
    const entry = effectiveMap?.[providerId];

    if (!isPlainObject(entry)) {
      return [];
    }

    const env = entry['env'];

    if (!Array.isArray(env)) {
      return [];
    }

    return env.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  providerEnvKeyList(providerId: string): string[] {
    return this.stableSecretKeyList(`provider:${providerId}`, this.providerEnvKeys(providerId));
  }

  mcpSecretEnvKeyList(configKey: string): string[] {
    return this.stableSecretKeyList(`mcpEnv:${configKey}`, this.mcpSecretEnvKeys(configKey));
  }

  mcpSecretHeaderKeyList(configKey: string): string[] {
    return this.stableSecretKeyList(`mcpHeader:${configKey}`, this.mcpSecretHeaderKeys(configKey));
  }

  /** The previous list instance while the keys are unchanged (no new array per change detection). */
  private stableSecretKeyList(cacheKey: string, keys: string[]): string[] {
    const previous = this.stableSecretKeyLists.get(cacheKey);

    if (previous && previous.length === keys.length && previous.every((item, index) => item === keys[index])) {
      return previous;
    }

    this.stableSecretKeyLists.set(cacheKey, keys);

    return keys;
  }

  /**
   * Catalog providers already declare credential env names; only custom / catalog-without-env
   * providers need a free-form "Add credential env" control.
   */
  canAddProviderCredentialEnv(providerId: string): boolean {
    const catalog = getBuiltinProvider(this.builtinProvidersCatalog(), providerId);

    return !(catalog && catalog.env.length > 0);
  }

  providerCatalogModels(providerId: string): Array<{ id: string; name: string }> {
    const catalog = getBuiltinProvider(this.builtinProvidersCatalog(), providerId);

    return catalog?.models?.length ? catalog.models : [];
  }

  /**
   * Built-in providers with catalog models are locked to that list; custom / catalog-without-models
   * still use free-text model ids.
   */
  canEditProviderModels(providerId: string): boolean {
    return this.providerCatalogModels(providerId).length === 0;
  }

  mapEntryStringListItems(path: string, key: string, field: string): string[] {
    const value = this.getNested(this.mapEntryObject(path, key), field);

    if (!Array.isArray(value)) {
      return [];
    }

    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  addProviderEnvKey(providerId: string): void {
    const name = this.draftProviderEnvName().trim();

    if (!name || this.isLocked('/providers') || !this.canAddProviderCredentialEnv(providerId)) {
      return;
    }

    const existing = this.providerEnvKeys(providerId);

    if (existing.includes(name)) {
      this.draftProviderEnvName.set('');

      return;
    }

    this.patchMapEntryField('providers', providerId, 'env', [...existing, name]);
    this.draftProviderEnvName.set('');
  }

  removeProviderEnvKey(providerId: string, envKey: string): void {
    if (this.isLocked('/providers') || !this.canAddProviderCredentialEnv(providerId)) {
      return;
    }

    const next = this.providerEnvKeys(providerId).filter((name) => name !== envKey);

    this.patchMapEntryField('providers', providerId, 'env', next.length ? next : undefined);

    if (this.secretKeys().includes(envKey)) {
      this.setSecretDraft(envKey, '');
    } else {
      this.secretDrafts.update((current) => {
        const copy = { ...current };

        delete copy[envKey];

        return copy;
      });
      this.clearSecretKeys.update((current) => {
        const cleared = new Set(current);

        cleared.delete(envKey);

        return cleared;
      });
    }
  }

  mapEntries(path: string, inheritedPath: string): ConfigMapEntryView[] {
    const localValue = this.getPath(path);
    const local = isPlainObject(localValue) ? localValue : {};
    const baselineMapRaw = this.readPath(this.baselineConfig(), path);
    const baselineLocal = isPlainObject(baselineMapRaw) ? baselineMapRaw : {};
    const inheritedKeysList = this.inheritedKeys(inheritedPath);
    const inherited = new Set(inheritedKeysList);
    const effectiveMap = this.getEffectiveMap(path);
    const pathLocked = this.isPathMutationLocked(path);
    // When a parent replace/scalar-locks the whole map, surface effective keys as read-only.
    const lockedEffectiveKeys = pathLocked && effectiveMap ? Object.keys(effectiveMap) : [];
    const activeKeys = [...new Set([...Object.keys(local), ...inheritedKeysList, ...lockedEffectiveKeys])].sort(
      (a, b) => a.localeCompare(b),
    );
    const deletedKeys = Object.keys(baselineLocal)
      .filter((key) => !(key in local) && !inherited.has(key))
      .sort((a, b) => a.localeCompare(b));
    const active = activeKeys.map((key) => {
      const localEntry = key in local ? local[key] : undefined;
      const value = localEntry !== undefined ? localEntry : effectiveMap?.[key];
      const isInherited = inherited.has(key) || (pathLocked && !(key in local));
      // Local stubs (e.g. `{ disabled: true }` on an inherited MCP) must mark dirty/saveable.
      const dirty = this.isMapEntryDirty(path, key);

      return {
        key,
        inherited: isInherited,
        dirty,
        deleted: false,
        summary:
          value !== undefined
            ? this.summarizeMapEntry(path, key, this.mapEntryObject(path, key))
            : $localize`:@@featureAgentConfig-inheritedEntrySummary:Inherited from a higher layer`,
      };
    });
    const deleted = deletedKeys.map((key) => ({
      key,
      inherited: false,
      dirty: true,
      deleted: true,
      summary: $localize`:@@featureAgentConfig-removedEntrySummary:Removed (unsaved)`,
    }));

    return [...active, ...deleted];
  }

  /** True when a map entry (whole object) differs from baseline - new, updated, or deleted. */
  isMapEntryDirty(mapPath: string, key: string): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baselineMap = this.readPath(this.baselineConfig(), mapPath);
    const currentMap = this.getPath(mapPath);
    const baselineEntry = isPlainObject(baselineMap) ? baselineMap[key] : undefined;
    const currentEntry = isPlainObject(currentMap) ? currentMap[key] : undefined;

    return !this.valuesEqual(baselineEntry, currentEntry);
  }

  addMapEntry(path: string, key: string, seed: JsonObject = {}): void {
    const trimmed = key.trim();

    if (this.isPathMutationLocked(path) || !trimmed || this.isMapKeyInherited(path, trimmed)) {
      return;
    }

    const current = isPlainObject(this.getPath(path)) ? { ...(this.getPath(path) as JsonObject) } : {};

    if (trimmed in current) {
      return;
    }

    current[trimmed] = structuredClone(seed);
    this.patchPath(path, current);
  }

  addBuiltinProvider(): void {
    const id = this.draftBuiltinProviderId().trim();

    if (!id || id === CUSTOM_PROVIDER_SELECT_VALUE) {
      return;
    }

    const catalog = getBuiltinProvider(this.builtinProvidersCatalog(), id);

    if (!catalog || this.isLocked('/providers')) {
      return;
    }

    this.addMapEntry('providers', catalog.id, {
      env: [...catalog.env],
      models: {},
    });
    this.draftBuiltinProviderId.set('');
    this.providerMapExpandedKey.set(catalog.id);
  }

  onProviderSelectChange(value: string): void {
    this.draftBuiltinProviderId.set(value);

    if (value !== CUSTOM_PROVIDER_SELECT_VALUE) {
      this.draftCustomProviderId.set('');
    }
  }

  addCustomProvider(): void {
    const id = this.draftCustomProviderId().trim();

    if (!id || this.isLocked('/providers') || !this.isCustomProviderMode()) {
      return;
    }

    this.addMapEntry('providers', id, { env: [], models: {} });
    this.draftCustomProviderId.set('');
    this.draftBuiltinProviderId.set('');
    this.providerMapExpandedKey.set(id);
  }

  builtinMcpServerOptionLabel(server: OpencodeBuiltinMcpServer): string {
    const label = builtinMcpServerLabel(server);

    return server.status === 'deprecated' ? `${label} (deprecated)` : label;
  }

  catalogMcpServerForConfigKey(configKey: string): OpencodeBuiltinMcpServer | undefined {
    const trimmed = configKey.trim();

    if (!trimmed) {
      return undefined;
    }

    const registry = this.mapEntryString('mcp.servers', trimmed, 'registry').trim();

    // Catalog identity requires registry claim whose config key matches (same rule as backend allow/deny).
    if (registry && mcpServerConfigKey(registry) === trimmed) {
      return getBuiltinMcpServer(this.builtinMcpServersCatalog(), registry);
    }

    return undefined;
  }

  isCatalogMcpServer(configKey: string): boolean {
    return !!this.catalogMcpServerForConfigKey(configKey);
  }

  mcpSecretEnvKeys(configKey: string): string[] {
    return this.mapEntryStringListItems('mcp.servers', configKey, 'secretEnv');
  }

  mcpSecretHeaderKeys(configKey: string): string[] {
    return this.mapEntryStringListItems('mcp.servers', configKey, 'secretHeaders');
  }

  mcpOAuthSecretKey(configKey: string): string {
    return mcpOAuthClientSecretKey(configKey);
  }

  /**
   * OAuth client fields only matter for remotes that already have oauth config,
   * editable custom remotes (user may need them), or catalog remotes that advertise OAuth.
   * Inherited entries are display-only: show OAuth only when parent already configured it.
   */
  showMcpOauthFields(configKey: string): boolean {
    if (this.mapEntryString('mcp.servers', configKey, 'type') !== 'remote') {
      return false;
    }

    if (this.mcpOauthHasConfiguredValues(configKey)) {
      return true;
    }

    // Inherited rows cannot be edited; empty OAuth chrome is noise.
    if (this.isMapEntryInherited('mcp.servers', configKey)) {
      return false;
    }

    if (!this.isCatalogMcpServer(configKey)) {
      return true;
    }

    return this.catalogMcpServerSuggestsOauth(configKey);
  }

  mcpRuntimeStatusFor(configKey: string): OpencodeMcpServerStatusDto | null {
    return this.mcpRuntimeStatuses()[configKey] ?? null;
  }

  mcpRuntimeStatusLabel(status: OpencodeMcpRuntimeStatus | undefined): string {
    switch (status) {
      case 'connected':
        return $localize`:@@featureAgentConfig-mcpStatusConnected:Connected`;
      case 'disabled':
        return $localize`:@@featureAgentConfig-mcpStatusDisabled:Disabled`;
      case 'failed':
        return $localize`:@@featureAgentConfig-mcpStatusFailed:Failed`;
      case 'needs_auth':
        return $localize`:@@featureAgentConfig-mcpStatusNeedsAuth:Needs authentication`;
      case 'needs_client_registration':
        return $localize`:@@featureAgentConfig-mcpStatusNeedsClientRegistration:Needs OAuth client registration`;
      default:
        return $localize`:@@featureAgentConfig-mcpStatusUnknown:Unknown`;
    }
  }

  mcpRuntimeStatusBadge(status: OpencodeMcpRuntimeStatus | undefined): ConfigMapEntryBadge | null {
    if (!status) {
      return null;
    }

    const color =
      status === 'connected'
        ? 'success'
        : status === 'needs_auth' || status === 'needs_client_registration' || status === 'disabled'
          ? 'warning'
          : 'danger';

    return { label: this.mcpRuntimeStatusLabel(status), color };
  }

  mcpAuthButtonDisabled(configKey: string): boolean {
    return this.mcpAuthBusyKey() === configKey || this.mcpAuthConnected(configKey) || this.mcpConfigApplying();
  }

  mcpAuthConnected(configKey: string): boolean {
    return this.mcpRuntimeStatusFor(configKey)?.status === 'connected';
  }

  mcpAuthButtonVariant(configKey: string): 'secondary' | 'success' {
    return this.mcpAuthConnected(configKey) ? 'success' : 'secondary';
  }

  mcpAuthButtonTitle(configKey: string): string {
    if (!this.mcpAuthConnected(configKey) && this.mcpConfigApplying()) {
      return this.mcpAuthApplyingLabel;
    }

    return this.mcpAuthConnected(configKey)
      ? $localize`:@@featureAgentConfig-mcpAuthConnected:Connected, no authentication needed`
      : $localize`:@@featureAgentConfig-mcpAuthStart:Authenticate`;
  }

  refreshMcpRuntimeStatuses(): void {
    if (!this.showMcpRuntimeAuth()) {
      return;
    }

    const clientId = this.clientId();
    const agentId = this.agentId();

    if (!clientId || !agentId) {
      return;
    }

    this.mcpRuntimeStatusLoading.set(true);
    this.mcpRuntimeStatusError.set(null);

    this.opencodeConfigService
      .listAgentMcpStatuses(clientId, agentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const next: Record<string, OpencodeMcpServerStatusDto> = {};

          for (const server of response.servers ?? []) {
            if (server?.name) {
              next[server.name] = server;
            }
          }

          this.mcpRuntimeStatuses.set(next);
          this.mcpRuntimeStatusLoading.set(false);
        },
        error: (err: { message?: string; error?: { message?: string } }) => {
          this.mcpRuntimeStatusError.set(
            err.error?.message ??
              err.message ??
              $localize`:@@featureAgentConfig-mcpStatusLoadFailed:Failed to load MCP runtime status`,
          );
          this.mcpRuntimeStatusLoading.set(false);
        },
      });
  }

  startMcpInteractiveAuth(configKey: string): void {
    if (!this.showMcpRuntimeAuth() || this.mcpAuthButtonDisabled(configKey)) {
      return;
    }

    const clientId = this.clientId();
    const agentId = this.agentId();

    if (!clientId || !agentId) {
      return;
    }

    this.mcpAuthBusyKey.set(configKey);
    this.mcpAuthError.set(null);

    this.opencodeConfigService
      .startAgentMcpAuth(clientId, agentId, configKey)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (started) => {
          this.mcpAuthBusyKey.set(null);
          this.mcpAuthPasteKey.set(configKey);
          this.mcpAuthPasteValue.set('');

          if (started.authorizationUrl && typeof window !== 'undefined') {
            window.open(started.authorizationUrl, '_blank', 'noopener,noreferrer');
          }

          this.pollMcpRuntimeStatusAfterAuth(configKey);
        },
        error: (err: { message?: string; error?: { message?: string } }) => {
          this.mcpAuthError.set(
            err.error?.message ??
              err.message ??
              $localize`:@@featureAgentConfig-mcpAuthStartFailed:Failed to start MCP authentication`,
          );
          this.mcpAuthBusyKey.set(null);
        },
      });
  }

  /**
   * Completes an authorization whose redirect could not reach Agenstra (e.g. the callback address is not reachable
   * from this browser): the user pastes the address the sign-in ended on; the backend checks it against the started
   * flow (state, issuer) exactly like the redirect.
   */
  completeMcpAuthWithPastedResponse(configKey: string): void {
    const clientId = this.clientId();
    const agentId = this.agentId();

    if (!this.showMcpRuntimeAuth() || !clientId || !agentId || this.mcpAuthPasteBusy()) {
      return;
    }

    const parsed = parseMcpAuthorizationResponse(this.mcpAuthPasteValue());

    if (!parsed.ok) {
      this.mcpAuthError.set(
        parsed.reason === 'denied'
          ? $localize`:@@featureAgentConfig-mcpAuthPasteDenied:The sign-in was not completed: ${parsed.detail ?? ''}:detail:`
          : parsed.reason === 'empty'
            ? $localize`:@@featureAgentConfig-mcpAuthPasteEmpty:Paste the address of the page the sign-in ended on.`
            : $localize`:@@featureAgentConfig-mcpAuthPasteMissing:This address contains no authorization response. Copy the full address from the address bar of that page.`,
      );

      return;
    }

    this.mcpAuthPasteBusy.set(true);
    this.mcpAuthError.set(null);

    this.opencodeConfigService
      .completeAgentMcpAuth(clientId, agentId, configKey, {
        code: parsed.code,
        state: parsed.state,
        ...(parsed.iss ? { iss: parsed.iss } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.mcpAuthPasteBusy.set(false);
          this.mcpAuthPasteKey.set(null);
          this.mcpAuthPasteValue.set('');

          if (status?.name) {
            this.mcpRuntimeStatuses.update((current) => ({ ...current, [status.name]: status }));
          }

          this.refreshMcpRuntimeStatuses();
        },
        error: (err: { message?: string; error?: { message?: string } }) => {
          this.mcpAuthPasteBusy.set(false);
          this.mcpAuthError.set(
            err.error?.message ??
              err.message ??
              $localize`:@@featureAgentConfig-mcpAuthPasteFailed:Failed to complete MCP authentication`,
          );
        },
      });
  }

  /** While the configuration is being applied, check its sync state until it is done (then refresh MCP statuses). */
  private pollConfigSyncWhilePending(): void {
    this.stopConfigSyncPoll();

    const clientId = this.clientId();
    const agentId = this.agentId();

    if (
      this.configSyncStatus() !== 'pending' ||
      !this.showMcpRuntimeAuth() ||
      !clientId ||
      !agentId ||
      typeof window === 'undefined'
    ) {
      return;
    }

    let attempts = 0;

    this.configSyncPollHandle = window.setInterval(() => {
      attempts += 1;

      if (attempts > 60) {
        this.stopConfigSyncPoll();

        return;
      }

      this.opencodeConfigService
        .getAgent(clientId, agentId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (dto) => {
            const status = dto.sync?.syncStatus ?? null;

            this.configSyncStatus.set(status);
            this.syncUnavailableModels.set(dto.sync?.unavailableModels ?? []);

            if (status !== 'pending') {
              this.stopConfigSyncPoll();
              this.refreshMcpRuntimeStatuses();
            }
          },
          error: () => undefined,
        });
    }, 3000);
  }

  private stopConfigSyncPoll(): void {
    if (this.configSyncPollHandle !== null && typeof window !== 'undefined') {
      window.clearInterval(this.configSyncPollHandle);
    }

    this.configSyncPollHandle = null;
  }

  private pollMcpRuntimeStatusAfterAuth(configKey: string): void {
    const clientId = this.clientId();
    const agentId = this.agentId();

    if (!clientId || !agentId || typeof window === 'undefined') {
      return;
    }

    let attempts = 0;
    const maxAttempts = 40;
    const handle = window.setInterval(() => {
      attempts += 1;
      this.opencodeConfigService
        .listAgentMcpStatuses(clientId, agentId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response) => {
            const next: Record<string, OpencodeMcpServerStatusDto> = {};

            for (const server of response.servers ?? []) {
              if (server?.name) {
                next[server.name] = server;
              }
            }

            this.mcpRuntimeStatuses.set(next);

            if (next[configKey]?.status === 'connected' || attempts >= maxAttempts) {
              window.clearInterval(handle);
            }
          },
          error: () => {
            if (attempts >= maxAttempts) {
              window.clearInterval(handle);
            }
          },
        });
    }, 3000);
  }

  private mcpOauthHasConfiguredValues(configKey: string): boolean {
    if (this.mapEntryString('mcp.servers', configKey, 'oauth.client_id').trim()) {
      return true;
    }

    if (this.mapEntryString('mcp.servers', configKey, 'oauth.scope').trim()) {
      return true;
    }

    if (this.mapEntryNumber('mcp.servers', configKey, 'oauth.callback_port') != null) {
      return true;
    }

    if (this.mapEntryString('mcp.servers', configKey, 'oauth.redirect_uri').trim()) {
      return true;
    }

    const secretKey = this.mcpOAuthSecretKey(configKey);

    return this.secretSet(secretKey) || !!this.secretDrafts()[secretKey]?.trim();
  }

  private catalogMcpServerSuggestsOauth(configKey: string): boolean {
    const catalog = this.catalogMcpServerForConfigKey(configKey);

    if (!catalog) {
      return false;
    }

    for (const remote of catalog.remotes ?? []) {
      const url = typeof remote.url === 'string' ? remote.url : '';

      if (/oauth/i.test(url)) {
        return true;
      }

      for (const header of remote.headers ?? []) {
        const description = typeof header.description === 'string' ? header.description : '';
        const name = typeof header.name === 'string' ? header.name : '';

        if (/oauth/i.test(description) || /oauth/i.test(name)) {
          return true;
        }
      }
    }

    return false;
  }

  canEditMcpTransport(configKey: string): boolean {
    return !this.isCatalogMcpServer(configKey);
  }

  canAddMcpSecretEnv(configKey: string): boolean {
    return !this.isCatalogMcpServer(configKey);
  }

  canAddMcpSecretHeader(configKey: string): boolean {
    return !this.isCatalogMcpServer(configKey);
  }

  onMcpSelectChange(value: string): void {
    this.draftBuiltinMcpServerName.set(value);

    if (value !== CUSTOM_MCP_SELECT_VALUE) {
      this.draftCustomMcpServerId.set('');
    }
  }

  addBuiltinMcpServer(): void {
    const registryName = this.draftBuiltinMcpServerName().trim();

    if (!registryName || registryName === CUSTOM_MCP_SELECT_VALUE || this.isLocked('/mcp/servers')) {
      return;
    }

    if (!isMcpServerAllowed(registryName, this.stringListItems('mcp_allow'), this.stringListItems('mcp_deny'))) {
      return;
    }

    const catalog = getBuiltinMcpServer(this.builtinMcpServersCatalog(), registryName);

    if (!catalog) {
      return;
    }

    const seed = seedMcpServerFromCatalog(catalog);

    if (!seed) {
      reportAgentConfigActionError(
        this.presentation(),
        $localize`:@@featureAgentConfig-mcpSeedFailed:Could not seed this MCP server from the registry catalog`,
        this.notify,
        this.error,
      );

      return;
    }

    const configKey = mcpServerConfigKey(catalog.name);
    const entry: JsonObject = {
      type: seed.type,
      registry: seed.registry ?? catalog.name,
      secretEnv: [...seed.secretEnv],
      secretHeaders: [...seed.secretHeaders],
    };

    if (seed.type === 'local') {
      entry['command'] = [...(seed.command ?? [])];

      if (seed.environment && Object.keys(seed.environment).length > 0) {
        entry['environment'] = { ...seed.environment };
      }
    } else {
      entry['url'] = seed.url ?? '';

      if (seed.headers && Object.keys(seed.headers).length > 0) {
        entry['headers'] = { ...seed.headers };
      }
    }

    this.addMapEntry('mcp.servers', configKey, entry);
    this.draftBuiltinMcpServerName.set('');
    this.mcpMapExpandedKey.set(configKey);
  }

  addCustomMcpServer(): void {
    const id = this.draftCustomMcpServerId().trim();

    if (!id || this.isLocked('/mcp/servers') || !this.isCustomMcpMode() || !this.customMcpAllowed()) {
      return;
    }

    this.addMapEntry('mcp.servers', id, {
      type: 'local',
      command: [],
      secretEnv: [],
      secretHeaders: [],
    });
    this.draftCustomMcpServerId.set('');
    this.draftBuiltinMcpServerName.set('');
    this.mcpMapExpandedKey.set(id);
  }

  addMcpSecretEnvKey(configKey: string): void {
    if (!this.canAddMcpSecretEnv(configKey) || this.isLocked('/mcp/servers')) {
      return;
    }

    const name = this.draftMcpSecretEnvName().trim();

    if (!name) {
      return;
    }

    const existing = this.mcpSecretEnvKeys(configKey);

    if (existing.includes(name)) {
      this.draftMcpSecretEnvName.set('');

      return;
    }

    this.patchMapEntryField('mcp.servers', configKey, 'secretEnv', [...existing, name]);
    this.draftMcpSecretEnvName.set('');
  }

  removeMcpSecretEnvKey(configKey: string, envKey: string): void {
    if (!this.canAddMcpSecretEnv(configKey) || this.isLocked('/mcp/servers')) {
      return;
    }

    this.patchMapEntryField(
      'mcp.servers',
      configKey,
      'secretEnv',
      this.mcpSecretEnvKeys(configKey).filter((item) => item !== envKey),
    );
  }

  addMcpSecretHeaderKey(configKey: string): void {
    if (!this.canAddMcpSecretHeader(configKey) || this.isLocked('/mcp/servers')) {
      return;
    }

    const name = this.draftMcpSecretHeaderName().trim();

    if (!name) {
      return;
    }

    const existing = this.mcpSecretHeaderKeys(configKey);

    if (existing.includes(name)) {
      this.draftMcpSecretHeaderName.set('');

      return;
    }

    this.patchMapEntryField('mcp.servers', configKey, 'secretHeaders', [...existing, name]);
    this.draftMcpSecretHeaderName.set('');
  }

  removeMcpSecretHeaderKey(configKey: string, headerKey: string): void {
    if (!this.canAddMcpSecretHeader(configKey) || this.isLocked('/mcp/servers')) {
      return;
    }

    this.patchMapEntryField(
      'mcp.servers',
      configKey,
      'secretHeaders',
      this.mcpSecretHeaderKeys(configKey).filter((item) => item !== headerKey),
    );
  }

  private normalizeCatalogProvider(provider: {
    id: string;
    name: string;
    env?: string[];
    models?: OpencodeBuiltinProvider['models'];
    npm?: string;
    api?: string;
  }): OpencodeBuiltinProvider {
    return {
      id: provider.id,
      name: provider.name,
      env: provider.env ?? [],
      models: provider.models ?? [],
      npm: provider.npm,
      api: provider.api,
    };
  }

  private cacheProvider(provider: OpencodeBuiltinProvider): void {
    const next = new Map(this.providerCatalogCache());

    next.set(provider.id, this.normalizeCatalogProvider(provider));
    this.providerCatalogCache.set(next);
  }

  private cacheMcpServer(server: OpencodeBuiltinMcpServer): void {
    const normalized = this.normalizeCatalogMcpServer(server);
    const next = new Map(this.mcpServerCatalogCache());

    next.set(normalized.name, normalized);
    this.mcpServerCatalogCache.set(next);
  }

  private hydrateCatalogEntriesFromConfig(): void {
    const providerIds = this.collectReferencedProviderIds();
    const mcpNames = this.collectReferencedMcpRegistryNames();
    const providerDetails$ =
      providerIds.length > 0
        ? forkJoin(providerIds.map((id) => this.opencodeConfigService.getProvider(id).pipe(catchError(() => of(null)))))
        : of([] as Array<OpencodeBuiltinProvider | null>);
    const mcpDetails$ =
      mcpNames.length > 0
        ? forkJoin(
            mcpNames.map((name) => this.opencodeConfigService.getMcpServer(name).pipe(catchError(() => of(null)))),
          )
        : of([] as Array<OpencodeBuiltinMcpServer | null>);
    // Seed default-model picker (native select) with a capped page.
    const seedProviders$ = this.opencodeConfigService
      .listProviders({ limit: 100 })
      .pipe(catchError(() => of({ providers: [] as OpencodeBuiltinProvider[], total: 0, limit: 100, offset: 0 })));

    forkJoin({
      providers: providerDetails$,
      mcpServers: mcpDetails$,
      seed: seedProviders$,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ providers, mcpServers, seed }) => {
        for (const provider of providers) {
          if (provider) {
            this.cacheProvider(this.normalizeCatalogProvider(provider));
          }
        }

        for (const server of mcpServers) {
          if (server) {
            this.cacheMcpServer(this.normalizeCatalogMcpServer(server));
          }
        }

        for (const provider of seed.providers ?? []) {
          this.cacheProvider(this.normalizeCatalogProvider(provider));
        }
      });
  }

  private collectReferencedProviderIds(): string[] {
    const ids = new Set<string>();
    const providers = this.readPath(this.config(), 'providers');

    if (isPlainObject(providers)) {
      for (const key of Object.keys(providers)) {
        if (key.trim()) {
          ids.add(key.trim());
        }
      }
    }

    for (const path of ['enabled_providers', 'disabled_providers'] as const) {
      for (const id of this.stringListItems(path)) {
        ids.add(id);
      }
    }

    for (const path of ['model_allow', 'model_deny'] as const) {
      for (const entry of this.stringListItems(path)) {
        const parsed = parseProviderModelRef(entry);

        if (parsed?.providerId) {
          ids.add(parsed.providerId);
        }
      }
    }

    const defaultModel = parseProviderModelRef(this.stringValue('model'));

    if (defaultModel?.providerId) {
      ids.add(defaultModel.providerId);
    }

    return [...ids];
  }

  private collectReferencedMcpRegistryNames(): string[] {
    const names = new Set<string>();
    const servers = this.readPath(this.config(), 'mcp.servers');

    if (isPlainObject(servers)) {
      for (const [key, value] of Object.entries(servers)) {
        const trimmed = key.trim();

        if (!trimmed) {
          continue;
        }

        if (isPlainObject(value) && typeof value['registry'] === 'string' && value['registry'].trim()) {
          names.add(value['registry'].trim());
          continue;
        }

        names.add(trimmed.includes('/') ? trimmed : trimmed.replace(/__/g, '/'));
      }
    }

    for (const path of ['mcp_allow', 'mcp_deny'] as const) {
      for (const id of this.stringListItems(path)) {
        const trimmed = id.trim();

        if (trimmed && trimmed !== CUSTOM_MCP_ALLOW_DENY_TOKEN) {
          names.add(trimmed);
        }
      }
    }

    return [...names];
  }

  private normalizeCatalogMcpServer(server: {
    name: string;
    title: string;
    description: string;
    version: string;
    status: string;
    websiteUrl?: string;
    packages?: unknown[];
    remotes?: unknown[];
  }): OpencodeBuiltinMcpServer {
    return {
      name: server.name,
      title: server.title || server.name,
      description: server.description || server.title || server.name,
      version: server.version,
      status: server.status,
      websiteUrl: server.websiteUrl,
      packages: Array.isArray(server.packages) ? (server.packages as OpencodeBuiltinMcpPackage[]) : [],
      remotes: Array.isArray(server.remotes) ? (server.remotes as OpencodeBuiltinMcpRemote[]) : [],
    };
  }

  appendKnownProviderToList(path: 'enabled_providers' | 'disabled_providers', id: string): void {
    const trimmed = id.trim();

    if (!trimmed || this.isLocked(`/${path}`)) {
      return;
    }

    const existing = this.stringListValue(path)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (existing.includes(trimmed)) {
      return;
    }

    this.setStringList(path, [...existing, trimmed].join('\n'));
  }

  appendKnownMcpToList(path: 'mcp_allow' | 'mcp_deny', id: string): void {
    const trimmed = id.trim();

    if (!trimmed || this.isLocked(`/${path}`)) {
      return;
    }

    const existing = this.stringListItems(path);

    if (existing.includes(trimmed)) {
      return;
    }

    this.setStringList(path, [...existing, trimmed].join('\n'));
  }

  onDefaultModelProviderChange(providerId: string): void {
    if (this.isLocked('/model')) {
      return;
    }

    this.draftDefaultModelProviderId.set(providerId);
    this.draftDefaultModelId.set('');
    this.applyDefaultModelDrafts();
  }

  onDefaultModelIdChange(modelId: string): void {
    if (this.isLocked('/model')) {
      return;
    }

    this.draftDefaultModelId.set(modelId);
    this.applyDefaultModelDrafts();
  }

  onDefaultModelFreeTextChange(value: string): void {
    if (this.isLocked('/model')) {
      return;
    }

    this.setString('model', value);
    this.syncDefaultModelDraftsFromConfig();
  }

  appendKnownModelToList(path: 'model_allow' | 'model_deny', providerId: string, modelId: string): void {
    const provider = providerId.trim();
    const model = modelId.trim();

    if (!provider || !model) {
      return;
    }

    if (this.isLocked(`/${path}`)) {
      return;
    }

    const ref = formatProviderModelRef(provider, model);
    const existing = this.stringListItems(path);

    if (existing.includes(ref)) {
      return;
    }

    this.setStringList(path, [...existing, ref].join('\n'));
  }

  addKnownAllowModel(): void {
    this.appendKnownModelToList('model_allow', this.draftAllowModelProviderId(), this.draftAllowModelId());
    this.draftAllowModelId.set('');

    if (this.unusedAllowModelOptions().length === 0) {
      this.clearAllowModelProviderSelection();
    }
  }

  addKnownDenyModel(): void {
    this.appendKnownModelToList('model_deny', this.draftDenyModelProviderId(), this.draftDenyModelId());
    this.draftDenyModelId.set('');

    if (this.unusedDenyModelOptions().length === 0) {
      this.clearDenyModelProviderSelection();
    }
  }

  builtinProviderLabel(provider: OpencodeBuiltinProvider): string {
    return `${provider.name} (${provider.id})`;
  }

  builtinModelLabel(model: { id: string; name: string }): string {
    return model.name === model.id ? model.id : `${model.name} (${model.id})`;
  }

  removeMapEntry(path: string, key: string): void {
    if (this.isPathMutationLocked(path) || this.isMapKeyInherited(path, key)) {
      return;
    }

    const current = isPlainObject(this.getPath(path)) ? { ...(this.getPath(path) as JsonObject) } : {};

    delete current[key];
    this.patchPath(path, Object.keys(current).length ? current : undefined);

    if (path === 'mcp.servers') {
      // Manual remove should not be auto-restored by allow/deny reconcile.
      const stash = new Map(this.mcpAllowDenyRemovalStash());

      stash.delete(key);
      this.mcpAllowDenyRemovalStash.set(stash);
    }

    if (path === 'providers') {
      const stash = new Map(this.providerAllowDenyRemovalStash());

      stash.delete(key);
      this.providerAllowDenyRemovalStash.set(stash);
    }
  }

  /**
   * Keep editable map / model fields aligned with allow/deny lists.
   * Local prohibited entries are deleted (stashed for restore); inherited ones are force-disabled.
   * Matches backend {@link enforceAllowDenyOnOverlay}.
   */
  private reconcileMcpServersWithAllowDeny(): void {
    this.reconcileMapAllowDeny('mcp.servers');
  }

  private reconcileProvidersWithAllowDeny(): void {
    this.reconcileMapAllowDeny('providers');
  }

  private buildEditorAllowDenyContext(): EnforceAllowDenyContext {
    return {
      mcpAllow: this.stringListItems('mcp_allow'),
      mcpDeny: this.stringListItems('mcp_deny'),
      enabledProviders: this.stringListItems('enabled_providers'),
      disabledProviders: this.stringListItems('disabled_providers'),
      modelAllow: this.stringListItems('model_allow'),
      modelDeny: this.stringListItems('model_deny'),
      inheritedMcpServerKeys: this.inheritedKeys('/mcp/servers'),
      inheritedProviderKeys: this.inheritedKeys('/providers'),
      effectiveMcpServers: this.getEffectiveMap('mcp.servers'),
    };
  }

  private reconcileMapAllowDeny(path: 'mcp.servers' | 'providers'): void {
    if (this.isPathMutationLocked(path)) {
      return;
    }

    const context = this.buildEditorAllowDenyContext();
    const inheritedPath = path === 'mcp.servers' ? '/mcp/servers' : '/providers';
    const beforeValue = this.getPath(path);
    const before = isPlainObject(beforeValue) ? { ...(beforeValue as JsonObject) } : {};
    const stash =
      path === 'mcp.servers' ? new Map(this.mcpAllowDenyRemovalStash()) : new Map(this.providerAllowDenyRemovalStash());
    const autoDisabled =
      path === 'mcp.servers'
        ? new Set(this.mcpAllowDenyAutoDisabledKeys())
        : new Set(this.providerAllowDenyAutoDisabledKeys());

    for (const key of Object.keys(before)) {
      if (this.isMapKeyInherited(path, key)) {
        continue;
      }

      if (this.isMapEntryAllowedByAllowDeny(path, key, before[key], context)) {
        continue;
      }

      if (isPlainObject(before[key])) {
        stash.set(key, structuredClone(before[key] as JsonObject));
      }
    }

    const enforced = enforceAllowDenyOnOverlay(this.config(), context, {
      seedMissingInheritedDisables: true,
      skipMcpServers: path !== 'mcp.servers',
      skipProviders: path !== 'providers',
      skipModelLists: true,
      skipDefaultModels: true,
    });
    const enforcedMapValue =
      path === 'mcp.servers' ? this.readPath(enforced, 'mcp.servers') : this.readPath(enforced, 'providers');
    const next = isPlainObject(enforcedMapValue) ? { ...(enforcedMapValue as JsonObject) } : {};

    for (const [key, entry] of [...stash.entries()]) {
      if (key in next || this.isMapKeyInherited(path, key)) {
        stash.delete(key);
        continue;
      }

      if (!this.isMapEntryAllowedByAllowDeny(path, key, entry, context)) {
        continue;
      }

      next[key] = structuredClone(entry);
      stash.delete(key);
    }

    for (const key of this.inheritedKeys(inheritedPath)) {
      const allowed = this.isMapEntryAllowedByAllowDeny(path, key, next[key], context);

      if (!allowed) {
        autoDisabled.add(key);
        continue;
      }

      if (!autoDisabled.has(key)) {
        continue;
      }

      const localEntry = isPlainObject(next[key]) ? (next[key] as JsonObject) : null;
      const cleared = this.withInheritedMapOverride(localEntry, { disabled: false });

      if (cleared) {
        next[key] = cleared;
      } else {
        delete next[key];
      }

      autoDisabled.delete(key);
    }

    if (path === 'mcp.servers') {
      this.mcpAllowDenyRemovalStash.set(stash);
      this.mcpAllowDenyAutoDisabledKeys.set(autoDisabled);
    } else {
      this.providerAllowDenyRemovalStash.set(stash);
      this.providerAllowDenyAutoDisabledKeys.set(autoDisabled);
    }

    const beforeJson = JSON.stringify(before);
    const nextJson = JSON.stringify(next);

    if (beforeJson !== nextJson) {
      this.patchPath(path, Object.keys(next).length ? next : undefined);
    }
  }

  private isMapEntryAllowedByAllowDeny(
    path: 'mcp.servers' | 'providers',
    key: string,
    entry: unknown,
    context: EnforceAllowDenyContext,
  ): boolean {
    if (path === 'providers') {
      return isProviderAllowed(key, context.enabledProviders, context.disabledProviders);
    }

    const localEntry = isPlainObject(entry) ? entry : null;
    const effectiveMap = context.effectiveMcpServers ?? {};
    const effectiveEntry = isPlainObject(effectiveMap[key]) ? (effectiveMap[key] as JsonObject) : null;
    const identitySource =
      localEntry && typeof localEntry['registry'] === 'string' ? localEntry : (effectiveEntry ?? localEntry);
    const identity = resolveMcpAllowDenyIdentity(key, identitySource, context.mcpAllow, context.mcpDeny);

    return isMcpServerAllowed(identity, context.mcpAllow, context.mcpDeny);
  }

  /** True when allow/deny prohibits this inherited/local entry (forced disable / delete). */
  isMapEntryForcedByAllowDeny(path: 'mcp.servers' | 'providers', key: string): boolean {
    return !this.isMapEntryAllowedByAllowDeny(
      path,
      key,
      this.mapEntryObject(path, key),
      this.buildEditorAllowDenyContext(),
    );
  }

  /** Build an inherited map stub limited to `disabled` / `hidden` override keys. */
  private withInheritedMapOverride(entry: JsonObject | null, patch: { disabled: boolean }): JsonObject | undefined {
    const next: JsonObject = {};

    if (entry) {
      for (const key of INHERITED_MAP_ENTRY_OVERRIDE_KEYS) {
        if (entry[key] !== undefined) {
          next[key] = entry[key];
        }
      }
    }

    if (patch.disabled) {
      next['disabled'] = true;
    } else {
      delete next['disabled'];
    }

    return Object.keys(next).length ? next : undefined;
  }

  /** Drop model allow/deny refs whose provider is outside provider allow/deny. */
  private reconcileModelListsWithProviderAllowDeny(): void {
    const context = this.buildEditorAllowDenyContext();
    const skipAllow = this.isLocked('/model_allow');
    const skipDeny = this.isLocked('/model_deny');

    if (skipAllow && skipDeny) {
      return;
    }

    const enforced = enforceAllowDenyOnOverlay(this.config(), context, {
      skipMcpServers: true,
      skipProviders: true,
      skipDefaultModels: true,
      skipModelLists: false,
    });

    for (const path of ['model_allow', 'model_deny'] as const) {
      if (this.isLocked(`/${path}`)) {
        continue;
      }

      const next = this.readPath(enforced, path);
      const current = this.getPath(path);

      if (JSON.stringify(current) !== JSON.stringify(next)) {
        this.patchPath(path, next === undefined ? undefined : next);
      }
    }
  }

  /** Clear default / small model when they fall outside provider or model allow/deny. */
  private reconcileDefaultModelsWithAllowDeny(): void {
    const context = this.buildEditorAllowDenyContext();
    const skipModel = this.isLocked('/model');
    const skipSmall = this.isLocked('/small_model');

    if (skipModel && skipSmall) {
      return;
    }

    const enforced = enforceAllowDenyOnOverlay(this.config(), context, {
      skipMcpServers: true,
      skipProviders: true,
      skipModelLists: true,
      skipDefaultModels: false,
    });

    for (const path of ['model', 'small_model'] as const) {
      if (this.isLocked(`/${path}`)) {
        continue;
      }

      const next = this.readPath(enforced, path);
      const current = this.getPath(path);

      if (JSON.stringify(current ?? null) !== JSON.stringify(next ?? null)) {
        this.patchPath(path, next === undefined ? undefined : next);
      }
    }

    this.syncDefaultModelDraftsFromConfig();
  }

  mapEntryObject(path: string, key: string): JsonObject {
    const localValue = this.getPath(path);
    const localEntry =
      isPlainObject(localValue) && isPlainObject(localValue[key]) ? (localValue[key] as JsonObject) : null;
    const effectiveMap = this.getEffectiveMap(path);
    const effectiveEntry = effectiveMap && isPlainObject(effectiveMap[key]) ? (effectiveMap[key] as JsonObject) : null;

    // Inherited disable/hidden stubs live only in the child overlay; merge onto parent for display.
    if (localEntry && effectiveEntry && this.isMapKeyInherited(path, key)) {
      return { ...effectiveEntry, ...localEntry };
    }

    if (localEntry) {
      return localEntry;
    }

    if (effectiveEntry) {
      return effectiveEntry;
    }

    return {};
  }

  mapEntryString(path: string, key: string, field: string): string {
    const entry = this.mapEntryObject(path, key);
    const value = this.getNested(entry, field);

    return typeof value === 'string' ? value : value == null ? '' : String(value);
  }

  mapEntryBoolean(path: string, key: string, field: string): boolean {
    return this.getNested(this.mapEntryObject(path, key), field) === true;
  }

  mapEntryNumber(path: string, key: string, field: string): number | null {
    const value = this.getNested(this.mapEntryObject(path, key), field);

    return typeof value === 'number' ? value : null;
  }

  mapEntryStringList(path: string, key: string, field: string): string {
    const value = this.getNested(this.mapEntryObject(path, key), field);

    if (Array.isArray(value)) {
      return value.filter((item): item is string => typeof item === 'string').join('\n');
    }

    if (isPlainObject(value)) {
      // Provider models are a keyed object; summarize as ids. Env/headers stay KEY=value.
      if (field === 'models') {
        return Object.keys(value).join('\n');
      }

      return Object.entries(value)
        .map(([envKey, envValue]) => `${envKey}=${typeof envValue === 'string' ? envValue : ''}`)
        .join('\n');
    }

    return '';
  }

  setMapEntryString(path: string, key: string, field: string, value: string): void {
    this.patchMapEntryField(path, key, field, value.trim() === '' ? undefined : value);
  }

  setMapEntryBoolean(path: string, key: string, field: string, value: boolean): void {
    if (field === 'disabled') {
      if (path === 'mcp.servers') {
        const autoDisabled = new Set(this.mcpAllowDenyAutoDisabledKeys());

        autoDisabled.delete(key);
        this.mcpAllowDenyAutoDisabledKeys.set(autoDisabled);
      }

      if (path === 'providers') {
        const autoDisabled = new Set(this.providerAllowDenyAutoDisabledKeys());

        autoDisabled.delete(key);
        this.providerAllowDenyAutoDisabledKeys.set(autoDisabled);
      }
    }

    this.patchMapEntryField(path, key, field, value || undefined);

    if (field === 'disabled' && path === 'mcp.servers') {
      this.reconcileMcpServersWithAllowDeny();
    }

    if (field === 'disabled' && path === 'providers') {
      this.reconcileProvidersWithAllowDeny();
    }
  }

  setMapEntryNumber(path: string, key: string, field: string, value: string): void {
    const trimmed = value.trim();

    this.patchMapEntryField(path, key, field, trimmed === '' ? undefined : Number(trimmed));
  }

  setMapEntryStringList(path: string, key: string, field: string, value: string, asObject = false): void {
    const lines = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (!lines.length) {
      this.patchMapEntryField(path, key, field, undefined);

      return;
    }

    if (asObject) {
      const record: JsonObject = {};

      for (const line of lines) {
        const split = line.indexOf('=');
        const envKey = (split >= 0 ? line.slice(0, split) : line).trim();
        const envValue = split >= 0 ? line.slice(split + 1) : '';

        if (envKey) {
          record[envKey] = envValue;
        }
      }

      this.patchMapEntryField(path, key, field, record);

      return;
    }

    this.patchMapEntryField(path, key, field, lines);
  }

  setProviderModels(providerKey: string, value: string): void {
    if (!this.canEditProviderModels(providerKey)) {
      return;
    }

    const lines = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const existing = this.mapEntryObject('providers', providerKey);
    const previousModels = isPlainObject(existing['models']) ? (existing['models'] as JsonObject) : {};
    const nextModels: JsonObject = {};

    for (const modelId of lines) {
      nextModels[modelId] = isPlainObject(previousModels[modelId]) ? previousModels[modelId] : {};
    }

    this.patchMapEntryField(
      'providers',
      providerKey,
      'models',
      Object.keys(nextModels).length ? nextModels : undefined,
    );
  }

  setMcpType(key: string, type: string): void {
    if (!this.canEditMcpTransport(key)) {
      return;
    }

    const entry: JsonObject = { ...this.mapEntryObject('mcp.servers', key), type };

    if (type === 'local') {
      delete entry['url'];
      delete entry['headers'];
      delete entry['oauth'];

      if (!Array.isArray(entry['command'])) {
        entry['command'] = [];
      }
    } else {
      delete entry['command'];
      delete entry['environment'];
      delete entry['cwd'];

      if (typeof entry['url'] !== 'string') {
        entry['url'] = '';
      }
    }

    if (!Array.isArray(entry['secretEnv'])) {
      entry['secretEnv'] = [];
    }

    if (!Array.isArray(entry['secretHeaders'])) {
      entry['secretHeaders'] = [];
    }

    this.replaceMapEntry('mcp.servers', key, entry);
  }

  objectArray(path: string): JsonObject[] {
    return this.asObjectArray(this.getPath(path));
  }

  displayObjectArray(path: string): JsonObject[] {
    return this.asObjectArray(this.getDisplayPath(path));
  }

  addPermissionRule(): void {
    if (this.isLocked('/permissions')) {
      return;
    }

    this.patchPath('permissions', [
      ...this.objectArray('permissions'),
      { action: 'bash', resource: '*', effect: 'ask' },
    ]);
  }

  addPolicyRule(): void {
    if (this.isLocked('/experimental') || this.isLocked('/experimental/policies')) {
      return;
    }

    const current = this.objectArray('experimental.policies');

    this.patchPath('experimental.policies', [...current, { effect: 'deny', action: 'provider.use', resource: '*' }]);
  }

  updateRuleField(path: string, index: number, field: string, value: string): void {
    if (this.isPathMutationLocked(path)) {
      return;
    }

    const rules = this.objectArray(path).map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index][field] = value;
    this.patchPath(path, rules);
  }

  removeRule(path: string, index: number): void {
    if (this.isPathMutationLocked(path)) {
      return;
    }

    const rules = this.objectArray(path).filter((_, ruleIndex) => ruleIndex !== index);

    this.patchPath(path, rules.length ? rules : undefined);
  }

  moveRule(path: string, index: number, delta: number): void {
    if (this.isPathMutationLocked(path)) {
      return;
    }

    const rules = this.objectArray(path).map((rule) => ({ ...rule }));
    const target = index + delta;

    if (target < 0 || target >= rules.length) {
      return;
    }

    const [item] = rules.splice(index, 1);

    rules.splice(target, 0, item);
    this.patchPath(path, rules);
  }

  /** Inherited (read-only) entries of an egress list from higher layers. */
  inheritedEgressItems(list: 'allow_hosts' | 'deny_hosts' | 'deny_url_patterns'): string[] {
    return this.inheritedItems(`/egress/${list}`).filter((item): item is string => typeof item === 'string');
  }

  /** Inherited (read-only) network exceptions from higher layers. */
  inheritedEgressNetworkRules(): JsonObject[] {
    return this.inheritedItems('/egress/network_allow').filter(isPlainObject);
  }

  /** Effective value of an egress scalar with its source (shown as a hint next to the local control). */
  egressScalarHint(key: 'mode' | 'blockPrivateNetworks' | 'blockIpLiterals' | 'logAllowed'): {
    value: string;
    source: string | null;
  } {
    const policy = this.draftEgress();

    return { value: String(policy[key]), source: policy.scalarSources[key] };
  }

  /** Tri-state select value for egress booleans (`''` = inherit / default). */
  egressBooleanSelectValue(key: 'block_private_networks' | 'block_ip_literals' | 'log_allowed'): string {
    const value = this.getDisplayPath(`egress.${key}`);

    return value === true ? 'true' : value === false ? 'false' : '';
  }

  setEgressBoolean(key: 'block_private_networks' | 'block_ip_literals' | 'log_allowed', value: string): void {
    if (this.isLocked(`/egress/${key}`)) {
      return;
    }

    this.patchPath(`egress.${key}`, value === 'true' ? true : value === 'false' ? false : undefined);
  }

  setEgressMode(value: string): void {
    if (this.isLocked('/egress/mode')) {
      return;
    }

    this.patchPath('egress.mode', value ? value : undefined);
  }

  addEgressNetworkRule(): void {
    if (this.isLocked('/egress/network_allow')) {
      return;
    }

    this.patchPath('egress.network_allow', [
      ...this.objectArray('egress.network_allow'),
      { protocol: 'tcp', ports: '22', destinations: [] },
    ]);
  }

  egressNetworkDestinations(rule: JsonObject): string {
    return Array.isArray(rule['destinations']) ? (rule['destinations'] as unknown[]).map(String).join(', ') : '';
  }

  updateEgressNetworkDestinations(index: number, value: string): void {
    if (this.isPathMutationLocked('egress.network_allow')) {
      return;
    }

    const rules = this.objectArray('egress.network_allow').map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index]['destinations'] = parseDestinationList(value);
    this.patchPath('egress.network_allow', rules);
  }

  addMessageFilterRule(): void {
    if (this.isLocked('/message_filters')) {
      return;
    }

    const current = this.objectArray('message_filters');

    this.patchPath('message_filters', [
      ...current,
      {
        name: nextMessageFilterRuleName(current),
        pattern: '',
        flags: 'gi',
        direction: 'bidirectional',
        action: 'flag',
        enabled: true,
      },
    ]);
  }

  updateMessageFilterAction(index: number, action: string): void {
    if (this.isPathMutationLocked('message_filters')) {
      return;
    }

    const rules = this.objectArray('message_filters').map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index]['action'] = action;

    if (action === 'replace') {
      rules[index]['replacement'] = typeof rules[index]['replacement'] === 'string' ? rules[index]['replacement'] : '';
    } else {
      delete rules[index]['replacement'];
    }

    this.patchPath('message_filters', rules);
  }

  setMessageFilterEnabled(index: number, enabled: boolean): void {
    if (this.isPathMutationLocked('message_filters')) {
      return;
    }

    const rules = this.objectArray('message_filters').map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index]['enabled'] = enabled;
    this.patchPath('message_filters', rules);
  }

  readPlugins(): Array<{
    index: number;
    packageName: string;
    optionsJson: string;
    inherited: boolean;
    dirty: boolean;
    deleted: boolean;
  }> {
    const value = this.getPath('plugins');
    const inheritedItems = this.inheritedItems('/plugins');
    const baselineRaw = this.readPath(this.baselineConfig(), 'plugins');
    const baselineArr = Array.isArray(baselineRaw) ? baselineRaw : [];
    const currentArr = Array.isArray(value) ? value : [];
    const inherited = inheritedItems.map((item, index) => this.toPluginEntryView(item, -1 - index, true, false, false));
    const current = currentArr.map((item, index) => {
      const dirty = !this.valuesEqual(baselineArr[index], item);

      return this.toPluginEntryView(item, index, false, dirty, false);
    });
    const deleted = baselineArr
      .slice(currentArr.length)
      .map((item, offset) => this.toPluginEntryView(item, currentArr.length + offset, false, true, true));

    return [...inherited, ...current, ...deleted];
  }

  isRuleEntryDirty(arrayPath: string, index: number): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    const baselineArr = this.readPath(this.baselineConfig(), arrayPath);
    const currentArr = this.getPath(arrayPath);
    const baselineRule = Array.isArray(baselineArr) ? baselineArr[index] : undefined;
    const currentRule = Array.isArray(currentArr) ? currentArr[index] : undefined;

    return !this.valuesEqual(baselineRule, currentRule);
  }

  ruleEntries(arrayPath: string): Array<JsonObject & { __index: number; __dirty: boolean; __deleted: boolean }> {
    const locked = this.isPathMutationLocked(arrayPath);
    const current = locked ? this.displayObjectArray(arrayPath) : this.objectArray(arrayPath);
    const baselineRaw = this.readPath(this.baselineConfig(), arrayPath);
    const baseline = Array.isArray(baselineRaw) ? baselineRaw.filter(isPlainObject) : [];
    const active = current.map((rule, index) => ({
      ...rule,
      __index: index,
      __dirty: locked ? false : this.isRuleEntryDirty(arrayPath, index),
      __deleted: false,
    }));
    const deleted = locked
      ? []
      : baseline.slice(current.length).map((rule, offset) => ({
          ...rule,
          __index: current.length + offset,
          __dirty: true,
          __deleted: true,
        }));

    return [...active, ...deleted];
  }

  pathListEntries(configPath: string, inheritedPath: string): PathListEntryView[] {
    const inherited = this.inheritedItems(inheritedPath)
      .filter((item): item is string => typeof item === 'string')
      .map((value, index) => ({
        value,
        inherited: true,
        index: -1 - index,
        dirty: false,
        deleted: false,
      }));
    const localRaw = this.getPath(configPath);
    const localValues = Array.isArray(localRaw)
      ? localRaw.filter((item): item is string => typeof item === 'string')
      : [];
    const baselineRaw = this.readPath(this.baselineConfig(), configPath);
    const baselineValues = Array.isArray(baselineRaw)
      ? baselineRaw.filter((item): item is string => typeof item === 'string')
      : [];
    const local = localValues.map((value, index) => ({
      value,
      inherited: false,
      index,
      dirty: !this.valuesEqual(baselineValues[index], value),
      deleted: false,
    }));
    const deleted = baselineValues.slice(localValues.length).map((value, offset) => ({
      value,
      inherited: false,
      index: localValues.length + offset,
      dirty: true,
      deleted: true,
    }));

    return [...inherited, ...local, ...deleted];
  }

  addPathListEntry(configPath: string, value: string): void {
    if (this.isPathMutationLocked(configPath)) {
      return;
    }

    const trimmed = value.trim();

    if (!trimmed) {
      return;
    }

    const current = Array.isArray(this.getPath(configPath)) ? [...(this.getPath(configPath) as string[])] : [];

    current.push(trimmed);
    this.patchPath(configPath, current);
  }

  updatePathListEntry(configPath: string, index: number, value: string): void {
    if (this.isPathMutationLocked(configPath) || index < 0) {
      return;
    }

    const current = Array.isArray(this.getPath(configPath)) ? [...(this.getPath(configPath) as string[])] : [];

    if (index >= current.length) {
      return;
    }

    current[index] = value;
    this.patchPath(configPath, current.length ? current : undefined);
  }

  removePathListEntry(configPath: string, index: number): void {
    if (this.isPathMutationLocked(configPath) || index < 0) {
      return;
    }

    const current = Array.isArray(this.getPath(configPath)) ? [...(this.getPath(configPath) as string[])] : [];

    if (index >= current.length) {
      return;
    }

    current.splice(index, 1);
    this.patchPath(configPath, current.length ? current : undefined);
  }

  onEditPathFile(path: string): void {
    const resolved = resolveLayerEditorPath(path);

    if (!resolved) {
      return;
    }

    this.editPathFile.emit(resolved);
  }

  onOpenExternalUrl(url: string): void {
    const trimmed = url.trim();

    if (classifyPathListValue(trimmed) !== 'url') {
      return;
    }

    this.openExternalUrl.emit(trimmed);
    window.open(trimmed, '_blank', 'noopener,noreferrer');
  }

  canEditLocalPathValue(value: string, inherited: boolean): boolean {
    return isEditableLocalPath(value, inherited);
  }

  isLocalEditorPathValue(value: string): boolean {
    return isLocalEditorPath(value);
  }

  isMapEntryInherited(path: string, key: string): boolean {
    return this.isMapKeyInherited(path, key);
  }

  pathValueKind(value: string): 'url' | 'local' | 'other' {
    return classifyPathListValue(value);
  }

  addPlugin(): void {
    if (this.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.getPath('plugins')) ? [...(this.getPath('plugins') as unknown[])] : [];

    current.push('');
    this.patchPath('plugins', current);
  }

  updatePluginPackage(index: number, packageName: string): void {
    if (this.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.getPath('plugins')) ? [...(this.getPath('plugins') as unknown[])] : [];
    const existing = current[index];

    if (isPlainObject(existing)) {
      current[index] = { ...existing, package: packageName };
    } else {
      current[index] = packageName;
    }

    this.patchPath('plugins', current);
  }

  updatePluginOptions(index: number, optionsJson: string): void {
    if (this.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.getPath('plugins')) ? [...(this.getPath('plugins') as unknown[])] : [];
    const packageName =
      typeof current[index] === 'string'
        ? current[index]
        : isPlainObject(current[index])
          ? String((current[index] as JsonObject)['package'] ?? '')
          : '';
    const trimmed = optionsJson.trim();

    if (!trimmed) {
      current[index] = packageName;
      this.patchPath('plugins', current);
      this.error.set(null);

      return;
    }

    try {
      current[index] = { package: packageName, options: JSON.parse(trimmed) as unknown };
      this.patchPath('plugins', current);
      this.error.set(null);
    } catch {
      this.error.set($localize`:@@featureAgentConfig-invalidPluginOptions:Invalid plugin options JSON`);
    }
  }

  removePlugin(index: number): void {
    if (this.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.getPath('plugins')) ? [...(this.getPath('plugins') as unknown[])] : [];

    current.splice(index, 1);
    this.patchPath('plugins', current.length ? current : undefined);
  }

  setWebsearchEnabled(enabled: boolean): void {
    if (this.isLocked('/websearch')) {
      return;
    }

    if (!enabled) {
      this.patchPath('websearch', false);

      return;
    }

    const current = this.getPath('websearch');

    if (isPlainObject(current)) {
      return;
    }

    this.patchPath('websearch', { provider: 'exa' });
  }

  setWebsearchProvider(provider: string): void {
    if (this.isLocked('/websearch')) {
      return;
    }

    this.patchPath('websearch', { provider });
  }

  setFormatterEnabled(enabled: boolean): void {
    if (this.isLocked('/formatter')) {
      return;
    }

    // Inherited formatter keys must remain; turning the root off would wipe parents.
    if (!enabled && this.inheritedKeys('/formatter').length > 0) {
      return;
    }

    if (!enabled) {
      this.patchPath('formatter', false);

      return;
    }

    const current = this.getPath('formatter');

    if (current === false || current === undefined) {
      this.patchPath('formatter', {});
    }
  }

  onCancel(): void {
    this.cancelled.emit();
  }

  onSave(): void {
    this.error.set(null);

    if (this.mode() === 'raw') {
      if (!this.commitRawToConfig()) {
        return;
      }
    } else if (!this.commitOverrides()) {
      return;
    }

    // Ensure allow/deny constraints are present in the overlay before PUT (backend re-checks too).
    this.reconcileMcpServersWithAllowDeny();
    this.reconcileProvidersWithAllowDeny();
    this.reconcileModelListsWithProviderAllowDeny();
    this.reconcileDefaultModelsWithAllowDeny();

    const overlay = this.config();
    const overridesOverlay = this.overrides();
    const heredityError =
      validateOverlayAgainstHeredity(overlay, this.lockedPaths(), this.inheritedAdditive()) ??
      validateOverlayAgainstHeredity(overridesOverlay, this.lockedPaths(), this.inheritedAdditive());

    if (heredityError) {
      this.error.set(heredityError);

      return;
    }

    const secrets = this.buildSecretsPayload();
    const payload = {
      config: overlay,
      overrides: overridesOverlay,
      ...(this.canManageLocks() ? { locks: this.locks() } : {}),
      ...(secrets ? { secrets } : {}),
    };

    this.saving.set(true);
    this.saveRequest(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dto) => {
          this.applyDto(dto);
          this.saving.set(false);
          reportAgentConfigSaved(
            this.presentation(),
            $localize`:@@featureAgentConfig-saved:Configuration saved.`,
            this.notify,
          );
          this.saved.emit(dto);
        },
        error: (err: { message?: string }) => {
          reportAgentConfigActionError(
            this.presentation(),
            err.message ?? $localize`:@@featureAgentConfig-saveFailed:Failed to save configuration`,
            this.notify,
            this.error,
          );
          this.saving.set(false);
        },
      });
  }

  private currentSnapshot(): string {
    let configValue: JsonObject = this.config();
    let overridesValue: JsonObject = this.overrides();

    if (this.mode() === 'raw') {
      try {
        configValue = JSON.parse(this.rawJson()) as JsonObject;
        // Raw view is the composed layer; snapshot treats it as absorbed config with cleared overrides.
        overridesValue = {};
      } catch {
        return `__invalid_raw__:${this.rawJson()}\0${this.overridesJson()}\0${JSON.stringify(this.secretDrafts())}\0${[
          ...this.clearSecretKeys(),
        ]
          .sort()
          .join(',')}`;
      }
    } else {
      try {
        overridesValue = JSON.parse(this.overridesJson()) as JsonObject;
      } catch {
        return `__invalid_overrides__:${JSON.stringify(this.config())}\0${this.overridesJson()}\0${JSON.stringify(
          this.secretDrafts(),
        )}\0${[...this.clearSecretKeys()].sort().join(',')}`;
      }
    }

    return JSON.stringify({
      config: configValue,
      overrides: overridesValue,
      locks: this.locks(),
      secretDrafts: this.secretDrafts(),
      clearSecretKeys: [...this.clearSecretKeys()].sort(),
    });
  }

  private captureBaseline(): void {
    this.baselineConfig.set(structuredClone(this.config()));
    this.baselineOverrides.set(structuredClone(this.overrides()));
    this.baselineLocks.set([...this.locks()]);
    this.baselineSnapshot.set(this.currentSnapshot());
  }

  private readPath(root: JsonObject, path: string): unknown {
    const segments = path.split('.');
    let current: unknown = root;

    for (const segment of segments) {
      if (!current || typeof current !== 'object' || Array.isArray(current)) {
        return undefined;
      }

      current = (current as JsonObject)[segment];
    }

    return current;
  }

  private valuesEqual(left: unknown, right: unknown): boolean {
    if (left === right) {
      return true;
    }

    if (left === undefined && right === undefined) {
      return true;
    }

    if (left === null && right === null) {
      return true;
    }

    return JSON.stringify(left) === JSON.stringify(right);
  }

  private pluginPackageName(entry: unknown): string | undefined {
    if (typeof entry === 'string') {
      return entry;
    }

    if (isPlainObject(entry) && typeof entry['package'] === 'string') {
      return entry['package'];
    }

    return undefined;
  }

  private pluginOptionsObject(entry: unknown): JsonObject | undefined {
    if (!isPlainObject(entry)) {
      return undefined;
    }

    const options = entry['options'];

    return isPlainObject(options) ? options : undefined;
  }

  private loadRequest() {
    const layer = this.layer();

    if (layer === 'global') {
      return this.opencodeConfigService.getGlobal();
    }

    const clientId = this.clientId();

    if (!clientId) {
      throw new Error('clientId is required');
    }

    if (layer === 'workspace') {
      return this.opencodeConfigService.getWorkspace(clientId);
    }

    const agentId = this.agentId();

    if (!agentId) {
      throw new Error('agentId is required');
    }

    return this.opencodeConfigService.getAgent(clientId, agentId);
  }

  private saveRequest(payload: {
    config: JsonObject;
    overrides: JsonObject;
    locks?: string[] | null;
    secrets?: Record<string, string> | null;
  }) {
    const layer = this.layer();

    if (layer === 'global') {
      return this.opencodeConfigService.putGlobal(payload);
    }

    const clientId = this.clientId();

    if (!clientId) {
      throw new Error('clientId is required');
    }

    if (layer === 'workspace') {
      return this.opencodeConfigService.putWorkspace(clientId, payload);
    }

    const agentId = this.agentId();

    if (!agentId) {
      throw new Error('agentId is required');
    }

    return this.opencodeConfigService.putAgent(clientId, agentId, payload);
  }

  private applyDto(dto: OpencodeConfigDto): void {
    const migrated = migrateConfigV1ToV2((dto.config ?? {}) as JsonObject);
    const migratedOverrides = migrateConfigV1ToV2((dto.overrides ?? {}) as JsonObject);

    this.config.set(migrated);
    this.overrides.set(migratedOverrides);
    this.effective.set(migrateConfigV1ToV2((dto.effective ?? {}) as JsonObject));
    this.rawJson.set(JSON.stringify(composeLayerOverlay(migrated, migratedOverrides), null, 2));
    this.overridesJson.set(JSON.stringify(migratedOverrides, null, 2));
    this.lockedPaths.set(dto.lockedPaths ?? []);
    this.locks.set(normalizeStoredLocks(dto.locks ?? []));
    this.inheritedAdditive.set(dto.inheritedAdditive ?? []);
    this.secretKeys.set(dto.secretKeys ?? []);
    this.platformPolicy.set(dto.platformPolicy ?? null);
    this.egressStatus.set(dto.egress ?? null);
    this.configSyncStatus.set(dto.sync?.syncStatus ?? null);
    this.syncUnavailableModels.set(dto.sync?.unavailableModels ?? []);
    this.secretDrafts.set({});
    this.clearSecretKeys.set(new Set());
    this.mcpAllowDenyRemovalStash.set(new Map());
    this.providerAllowDenyRemovalStash.set(new Map());
    this.mcpAllowDenyAutoDisabledKeys.set(new Set());
    this.providerAllowDenyAutoDisabledKeys.set(new Set());
    this.draftProviderEnvName.set('');
    this.syncDefaultModelDraftsFromConfig();
    this.loading.set(false);
    this.validateRaw();
    this.validateOverrides();
    this.captureBaseline();
    // Seed inherited disable stubs only - do not delete owning-layer entries or clear
    // models on load (that emptied fields / marked dirty). Destructive reconcile runs
    // when allow/deny lists change and again on save; backend also enforces on PUT.
    this.seedInheritedAllowDenyDisablesOnLoad();
    this.refreshMcpRuntimeStatuses();
    this.pollConfigSyncWhilePending();
  }

  /** Additive-only hydrate: force `{ disabled: true }` on prohibited inherited map keys. */
  private seedInheritedAllowDenyDisablesOnLoad(): void {
    const context = this.buildEditorAllowDenyContext();

    if (!this.isPathMutationLocked('mcp.servers')) {
      const beforeValue = this.getPath('mcp.servers');
      const before = isPlainObject(beforeValue) ? { ...(beforeValue as JsonObject) } : {};
      const enforced = enforceAllowDenyOnOverlay(this.config(), context, {
        seedMissingInheritedDisables: true,
        seedInheritedDisablesOnly: true,
        skipProviders: true,
        skipModelLists: true,
        skipDefaultModels: true,
      });
      const nextValue = this.readPath(enforced, 'mcp.servers');
      const next = isPlainObject(nextValue) ? { ...(nextValue as JsonObject) } : {};
      const autoDisabled = new Set(this.mcpAllowDenyAutoDisabledKeys());

      for (const key of this.inheritedKeys('/mcp/servers')) {
        if (!this.isMapEntryAllowedByAllowDeny('mcp.servers', key, next[key] ?? before[key], context)) {
          autoDisabled.add(key);
        }
      }

      this.mcpAllowDenyAutoDisabledKeys.set(autoDisabled);

      if (JSON.stringify(before) !== JSON.stringify(next)) {
        this.patchPath('mcp.servers', Object.keys(next).length ? next : undefined);
      }
    }

    if (!this.isPathMutationLocked('providers')) {
      const beforeValue = this.getPath('providers');
      const before = isPlainObject(beforeValue) ? { ...(beforeValue as JsonObject) } : {};
      const enforced = enforceAllowDenyOnOverlay(this.config(), context, {
        seedMissingInheritedDisables: true,
        seedInheritedDisablesOnly: true,
        skipMcpServers: true,
        skipModelLists: true,
        skipDefaultModels: true,
      });
      const nextValue = this.readPath(enforced, 'providers');
      const next = isPlainObject(nextValue) ? { ...(nextValue as JsonObject) } : {};
      const autoDisabled = new Set(this.providerAllowDenyAutoDisabledKeys());

      for (const key of this.inheritedKeys('/providers')) {
        if (!this.isMapEntryAllowedByAllowDeny('providers', key, next[key] ?? before[key], context)) {
          autoDisabled.add(key);
        }
      }

      this.providerAllowDenyAutoDisabledKeys.set(autoDisabled);

      if (JSON.stringify(before) !== JSON.stringify(next)) {
        this.patchPath('providers', Object.keys(next).length ? next : undefined);
      }
    }
  }

  private syncDefaultModelDraftsFromConfig(): void {
    const parsed = parseProviderModelRef(this.stringValue('model'));

    this.draftDefaultModelProviderId.set(parsed?.providerId ?? '');
    this.draftDefaultModelId.set(parsed?.modelId ?? '');
  }

  private applyDefaultModelDrafts(): void {
    const provider = this.draftDefaultModelProviderId().trim();
    const model = this.draftDefaultModelId().trim();

    if (!provider || !model) {
      this.setString('model', '');

      return;
    }

    this.setString('model', formatProviderModelRef(provider, model));
  }

  private validateRaw(): void {
    try {
      const parsed = JSON.parse(this.rawJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.lockedPaths(), this.inheritedAdditive());

      this.rawError.set(message);
    } catch {
      this.rawError.set($localize`:@@featureAgentConfig-invalidJson:Invalid JSON`);
    }
  }

  private validateOverrides(): void {
    try {
      const parsed = JSON.parse(this.overridesJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.lockedPaths(), this.inheritedAdditive());

      this.overridesError.set(message);

      if (!message) {
        this.overrides.set(migrateConfigV1ToV2(parsed));
      }
    } catch {
      this.overridesError.set($localize`:@@featureAgentConfig-invalidJson:Invalid JSON`);
    }
  }

  /**
   * Commit Advanced overrides JSON into `overrides`.
   * Returns false when JSON/heredity validation fails.
   */
  private commitOverrides(): boolean {
    try {
      const parsed = JSON.parse(this.overridesJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.lockedPaths(), this.inheritedAdditive());

      if (message) {
        this.overridesError.set(message);
        this.error.set(message);

        return false;
      }

      this.overrides.set(migrateConfigV1ToV2(parsed));
      this.overridesError.set(null);

      return true;
    } catch {
      const message = $localize`:@@featureAgentConfig-invalidJson:Invalid JSON`;

      this.overridesError.set(message);
      this.error.set(message);

      return false;
    }
  }

  /**
   * Absorb Configuration JSON into `config` and clear overrides.
   * Raw view is compose(config, overrides); saving collapses that into structured config.
   */
  private commitRawToConfig(): boolean {
    try {
      const parsed = JSON.parse(this.rawJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.lockedPaths(), this.inheritedAdditive());

      if (message) {
        this.rawError.set(message);
        this.error.set(message);

        return false;
      }

      this.config.set(migrateConfigV1ToV2(parsed));
      this.overrides.set({});
      this.overridesJson.set('{}');
      this.rawError.set(null);
      this.overridesError.set(null);

      return true;
    } catch {
      const message = $localize`:@@featureAgentConfig-invalidJson:Invalid JSON`;

      this.rawError.set(message);
      this.error.set(message);

      return false;
    }
  }

  private buildSecretsPayload(): Record<string, string> | null {
    const payload: Record<string, string> = {};
    let touched = false;
    const providerEnvNames = new Set<string>();

    for (const entry of this.providerEntries()) {
      for (const envKey of this.providerEnvKeys(entry.key)) {
        providerEnvNames.add(envKey);
      }
    }

    const keys = new Set<string>([...NETWORK_KEYS, ...providerEnvNames, ...this.clearSecretKeys()]);

    for (const key of keys) {
      const value = this.secretDrafts()[key]?.trim() ?? '';

      if (value) {
        payload[key] = value;
        touched = true;
      } else if (this.clearSecretKeys().has(key)) {
        payload[key] = '';
        touched = true;
      }
    }

    return touched ? payload : null;
  }

  private isPathMutationLocked(path: string): boolean {
    const pointer = `/${path.replace(/\./g, '/')}`;
    const root = `/${path.split('.')[0]}`;

    return this.isLocked(pointer) || this.isLocked(root);
  }

  /**
   * Value shown in the structured editor: local overlay when set, otherwise the merged
   * effective value when the path is locked by a higher layer (so disabled fields are not blank).
   */
  private getDisplayPath(path: string): unknown {
    const local = this.getPath(path);

    if (local !== undefined) {
      return local;
    }

    if (this.isPathMutationLocked(path)) {
      return this.readPath(this.effective(), path);
    }

    return undefined;
  }

  private asObjectArray(value: unknown): JsonObject[] {
    return Array.isArray(value) ? value.filter(isPlainObject) : [];
  }

  private toPluginEntryView(
    item: unknown,
    index: number,
    inherited: boolean,
    dirty: boolean,
    deleted: boolean,
  ): {
    index: number;
    packageName: string;
    optionsJson: string;
    inherited: boolean;
    dirty: boolean;
    deleted: boolean;
  } {
    if (typeof item === 'string') {
      return {
        index,
        packageName: item,
        optionsJson: '',
        inherited,
        dirty,
        deleted,
      };
    }

    if (isPlainObject(item) && typeof item['package'] === 'string') {
      const options = item['options'];

      return {
        index,
        packageName: item['package'],
        optionsJson: options === undefined ? '' : JSON.stringify(options, null, 2),
        inherited,
        dirty,
        deleted,
      };
    }

    return {
      index,
      packageName: '',
      optionsJson: JSON.stringify(item, null, 2),
      inherited,
      dirty,
      deleted,
    };
  }

  private isMapKeyInherited(path: string, key: string): boolean {
    return this.inheritedKeys(`/${path.replace(/\./g, '/')}`).includes(key);
  }

  private getEffectiveMap(path: string): JsonObject | null {
    const segments = path.split('.');
    let current: unknown = this.effective();

    for (const segment of segments) {
      if (!isPlainObject(current)) {
        return null;
      }

      current = current[segment];
    }

    return isPlainObject(current) ? current : null;
  }

  private summarizeMapEntry(path: string, key: string, value: unknown): string {
    if (!isPlainObject(value)) {
      return key;
    }

    if (path === 'mcp.servers') {
      const type = typeof value['type'] === 'string' ? value['type'] : 'server';
      const target =
        type === 'remote'
          ? typeof value['url'] === 'string'
            ? value['url']
            : ''
          : Array.isArray(value['command'])
            ? value['command'].filter((part): part is string => typeof part === 'string').join(' ')
            : '';

      return `${type}${target ? `: ${target}` : ''}`;
    }

    if (path === 'commands') {
      return typeof value['description'] === 'string' ? value['description'] : 'command';
    }

    if (path === 'agents') {
      const mode = typeof value['mode'] === 'string' ? value['mode'] : 'agent';
      const model = typeof value['model'] === 'string' ? value['model'] : '';

      return model ? `${mode} (${model})` : mode;
    }

    if (path === 'references') {
      if (typeof value['path'] === 'string') {
        return `path: ${value['path']}`;
      }

      if (typeof value['repository'] === 'string') {
        return `git: ${value['repository']}`;
      }
    }

    if (path === 'providers') {
      const catalog = getBuiltinProvider(this.builtinProvidersCatalog(), key);
      const models = isPlainObject(value['models']) ? Object.keys(value['models']).length : 0;
      const modelSummary = models ? `${models} model(s)` : 'provider';

      return catalog ? `${catalog.name} (${modelSummary})` : modelSummary;
    }

    if (path === 'formatter') {
      return value['disabled'] === true ? 'disabled' : 'enabled';
    }

    return key;
  }

  private replaceMapEntry(path: string, key: string, entry: JsonObject): void {
    if (this.isPathMutationLocked(path) || this.isMapKeyInherited(path, key)) {
      return;
    }

    const current = isPlainObject(this.getPath(path)) ? { ...(this.getPath(path) as JsonObject) } : {};

    current[key] = entry;
    this.patchPath(path, current);
  }

  private patchMapEntryField(path: string, key: string, field: string, value: unknown): void {
    if (this.isPathMutationLocked(path)) {
      return;
    }

    const rootField = field.split('.')[0] ?? field;
    const inherited = this.isMapKeyInherited(path, key);

    if (inherited && !(INHERITED_MAP_ENTRY_OVERRIDE_KEYS as readonly string[]).includes(rootField)) {
      return;
    }

    // Child layers may only stub `disabled` / `hidden` onto inherited entries - never copy the parent body.
    if (inherited) {
      const localMap = isPlainObject(this.getPath(path)) ? { ...(this.getPath(path) as JsonObject) } : {};
      const priorLocal = isPlainObject(localMap[key]) ? { ...(localMap[key] as JsonObject) } : {};

      this.setNested(priorLocal, field, value);

      for (const entryKey of Object.keys(priorLocal)) {
        if (!(INHERITED_MAP_ENTRY_OVERRIDE_KEYS as readonly string[]).includes(entryKey)) {
          delete priorLocal[entryKey];
        }
      }

      if (Object.keys(priorLocal).length === 0) {
        delete localMap[key];
        this.patchPath(path, Object.keys(localMap).length ? localMap : undefined);

        return;
      }

      localMap[key] = priorLocal;
      this.patchPath(path, localMap);

      return;
    }

    const entry = { ...this.mapEntryObject(path, key) };

    this.setNested(entry, field, value);
    this.replaceMapEntry(path, key, entry);
  }

  private getNested(source: JsonObject, field: string): unknown {
    const segments = field.split('.');
    let current: unknown = source;

    for (const segment of segments) {
      if (!isPlainObject(current)) {
        return undefined;
      }

      current = current[segment];
    }

    return current;
  }

  private setNested(target: JsonObject, field: string, value: unknown): void {
    const segments = field.split('.');

    if (hasUnsafePathSegment(segments)) {
      return;
    }

    let cursor: JsonObject = target;

    for (let index = 0; index < segments.length - 1; index++) {
      const segment = segments[index];

      if (segment === '__proto__' || segment === 'constructor' || segment === 'prototype') {
        return;
      }

      const next = cursor[segment];

      if (!isPlainObject(next)) {
        cursor[segment] = {};
      }

      cursor = cursor[segment] as JsonObject;
    }

    const leaf = segments[segments.length - 1];

    if (leaf === '__proto__' || leaf === 'constructor' || leaf === 'prototype') {
      return;
    }

    if (value === undefined) {
      delete cursor[leaf];
    } else {
      cursor[leaf] = value as never;
    }
  }

  private getPath(path: string): unknown {
    const segments = path.split('.');
    let current: unknown = this.config();

    for (const segment of segments) {
      if (!current || typeof current !== 'object' || Array.isArray(current)) {
        return undefined;
      }

      current = (current as JsonObject)[segment];
    }

    return current;
  }

  private patchPath(path: string, value: unknown): void {
    const segments = path.split('.');

    if (hasUnsafePathSegment(segments)) {
      return;
    }

    const root = structuredClone(this.config());
    let cursor: JsonObject = root;

    for (let index = 0; index < segments.length - 1; index++) {
      const segment = segments[index];

      if (segment === '__proto__' || segment === 'constructor' || segment === 'prototype') {
        return;
      }

      const next = cursor[segment];

      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        cursor[segment] = {};
      }

      cursor = cursor[segment] as JsonObject;
    }

    const leaf = segments[segments.length - 1];

    if (leaf === '__proto__' || leaf === 'constructor' || leaf === 'prototype') {
      return;
    }

    if (value === undefined) {
      delete cursor[leaf];
    } else {
      cursor[leaf] = value as never;
    }

    this.pruneEmpty(root);
    this.config.set(root);
  }

  /**
   * Drop local overlay values for a lock pointer so the locked snapshot is the inherited/default
   * value (effective), not an in-progress edit on this layer.
   */
  private resetLocalValuesForLock(pointer: string): void {
    const tabId = parseTabIdFromLock(pointer);

    if (tabId) {
      for (const owned of AGENT_CONFIG_TAB_LOCK_PATHS[tabId]) {
        this.resetLocalValuesForLock(owned);
      }

      return;
    }

    if (pointer === '/overrides') {
      this.overrides.set({});

      return;
    }

    if (pointer.startsWith('/secrets/')) {
      const key = pointer.slice('/secrets/'.length);

      if (!key) {
        return;
      }

      this.secretDrafts.update((current) => {
        const next = { ...current };

        delete next[key];

        return next;
      });

      if (this.secretKeys().includes(key)) {
        this.clearSecretKeys.update((current) => new Set(current).add(key));
      }

      return;
    }

    const dotPath = pointer.replace(/^\//, '').replace(/\//g, '.');

    if (!dotPath) {
      return;
    }

    this.clearPathInObject(this.config, dotPath);
    this.clearPathInObject(this.overrides, dotPath);
  }

  private clearPathInObject(target: { (): JsonObject; set(value: JsonObject): void }, path: string): void {
    const segments = path.split('.');
    const root = structuredClone(target());
    let cursor: JsonObject = root;

    for (let index = 0; index < segments.length - 1; index++) {
      const segment = segments[index];

      if (segment === '__proto__' || segment === 'constructor' || segment === 'prototype') {
        return;
      }

      const next = cursor[segment];

      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        return;
      }

      cursor = next as JsonObject;
    }

    delete cursor[segments[segments.length - 1]];
    this.pruneEmpty(root);
    target.set(root);
  }

  private pruneEmpty(node: JsonObject): void {
    for (const [key, value] of Object.entries(node)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        this.pruneEmpty(value as JsonObject);

        if (Object.keys(value as JsonObject).length === 0) {
          delete node[key];
        }
      }
    }
  }
}
