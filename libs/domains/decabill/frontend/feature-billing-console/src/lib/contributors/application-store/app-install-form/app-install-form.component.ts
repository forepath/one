import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcCheckPickerComponent,
  type FpcCheckPickerItem,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { ResourceLimitsFieldsComponent } from '../../../shared/resource-limits-fields/resource-limits-fields.component';
import type { ResourceLimitsRow } from '../../../shared/resource-limits-fields/resource-limits.util';
import { appText, portModeLabels, swarmPortModeLabels } from '../application-store.labels';
import type {
  AppBindingsRequest,
  AppEnvField,
  AppInstallation,
  AppStoreAccessOverview,
  AppStoreAddressKind,
  AppStoreHostOptions,
  AppStoreWebEntryServer,
  AppTemplate,
  HostnameKind,
  PortMode,
} from '../application-store.types';

import {
  activeLimitRows,
  addressOptionsFor,
  hostWithout,
  portNumbers,
  visibleEnvFields,
} from './app-install-form.utils';

/**
 * Form sections of an installation (install wizard steps and the settings modal): `settings` (the template's
 * `.env` entries: store fields, generated secrets and advanced fields folded away), `access` (ports, hostnames,
 * dependencies, networks) and `resources` (limits per service). Edits the given `values` / `bindings` objects in place and emits `changed`.
 */
@Component({
  selector: 'framework-app-install-form',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcCheckPickerComponent,
    FpcCollapsibleCardComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    ResourceLimitsFieldsComponent,
  ],
  templateUrl: './app-install-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallFormComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly section = input.required<'settings' | 'access' | 'resources'>();
  readonly template = input.required<AppTemplate>();
  readonly overview = input<AppStoreAccessOverview | null>(null);
  /** The application runs in a swarm: other words, and web addresses lead to its entry server. */
  readonly swarm = input(false);
  readonly entryServer = input<AppStoreWebEntryServer | null>(null);
  /** Addresses and networks of the server (null while loading). */
  readonly hostOptions = input<AppStoreHostOptions | null>(null);
  readonly values = input.required<Record<string, string>>();
  readonly bindings = input.required<AppBindingsRequest>();
  /** Installation being changed (settings modal): generated values can be regenerated, its own hostname is free. */
  readonly installation = input<AppInstallation | null>(null);
  readonly regenerate = input<string[]>([]);
  /** Resource limits, one row per service. */
  readonly limits = input<ResourceLimitsRow[]>([]);
  /** Opens the advanced settings (a field inside needs attention). */
  readonly openAdvanced = input(false);
  readonly changed = output<void>();

  readonly portModes = computed(() => (this.swarm() ? swarmPortModeLabels() : portModeLabels()));
  private readonly serverTexts = {
    resources: $localize`:@@featureAppStore-sectionResources:Resource limits`,
    resourcesHint: $localize`:@@featureAppStore-resourcesHint:Suggested by the template. An application that needs more memory than its limit is restarted.`,
    resourcesNone: $localize`:@@featureAppStore-resourcesNone:This application was installed without limits. It keeps running without until you set some.`,
    settings: $localize`:@@featureAppStore-sectionSettings:Settings`,
    advanced: $localize`:@@featureAppStore-sectionAdvanced:Advanced settings`,
    noSettings: $localize`:@@featureAppStore-noSettings:This application needs no settings: everything is set automatically.`,
    generatedHint: $localize`:@@featureAppStore-generatedHint:Leave empty to generate a random value.`,
    generatedKept: $localize`:@@featureAppStore-generatedKept:Generated. Leave empty to keep it.`,
    regenerate: $localize`:@@featureAppStore-regenerate:Generate a new value on save`,
    ports: $localize`:@@featureAppStore-sectionPorts:Ports`,
    portMode: $localize`:@@featureAppStore-portMode:Reachable from`,
    hostPort: $localize`:@@featureAppStore-hostPort:Port on the server`,
    address: $localize`:@@featureAppStore-portAddressLabel:Address`,
    chooseAddress: $localize`:@@featureAppStore-chooseAddress:Choose an address`,
    addressesLoading: $localize`:@@featureAppStore-addressesLoading:Reading the addresses of the server...`,
    addressesUnavailable: $localize`:@@featureAppStore-addressesUnavailable:The addresses of the server could not be read (Network add-on). Try again later.`,
    noAddresses: $localize`:@@featureAppStore-noAddresses:The server has no address this port can be published on. Public addresses are only offered for ports the application allows publicly.`,
    addressMissing: $localize`:@@featureAppStore-addressMissing:not found on the server`,
    kindInterconnect: $localize`:@@featureAppStore-addressInterconnect:Interconnect`,
    kindPrivate: $localize`:@@featureAppStore-addressPrivate:private`,
    kindPublic: $localize`:@@featureAppStore-addressPublic:public`,
    hostnames: $localize`:@@featureAppStore-sectionHostnames:Web address`,
    httpEnabled: $localize`:@@featureAppStore-httpEnabled:Publish over HTTPS`,
    hostnameKind: $localize`:@@featureAppStore-hostnameKind:Hostname`,
    kindService: $localize`:@@featureAppStore-kindService:The service's hostname`,
    kindRandom: $localize`:@@featureAppStore-kindRandom:A random address`,
    randomHint: $localize`:@@featureAppStore-randomHint:A generated address like calm-otter-7jrxg under the platform's domain, with its DNS record. It is assigned when the application is installed.`,
    zonePlatform: $localize`:@@featureAppStore-zonePlatform:platform domain`,
    zoneCustomer: $localize`:@@featureAppStore-zoneCustomer:own domain`,
    zonePending: $localize`:@@featureAppStore-zonePending:not delegated yet`,
    kindDns: $localize`:@@featureAppStore-kindDns:A domain of the DNS add-on`,
    kindCustom: $localize`:@@featureAppStore-kindCustom:My own hostname`,
    domain: $localize`:@@featureAppStore-domain:Domain`,
    recordName: $localize`:@@featureAppStore-recordName:Name`,
    recordNameHint: $localize`:@@featureAppStore-recordNameHint:Leave empty to use the domain itself.`,
    customHostname: $localize`:@@featureAppStore-customHostname:Hostname`,
    customHostnameHint: $localize`:@@featureAppStore-customHostnameHint:Point its A record to the server.`,
    serviceHostnameTaken: $localize`:@@featureAppStore-serviceHostnameTaken:The service's hostname is used by another application.`,
    dependencies: $localize`:@@featureAppStore-sectionDependencies:Uses`,
    bundled: $localize`:@@featureAppStore-depBundled:Included in this application`,
    useInstalled: $localize`:@@featureAppStore-depInstalled:An installed application of this service`,
    noInstalled: $localize`:@@featureAppStore-depNoneInstalled:No matching application is installed on this service.`,
    installation: $localize`:@@featureAppStore-depInstallation:Application`,
    networks: $localize`:@@featureAppStore-sectionNetworks:Docker networks`,
    networksLabel: $localize`:@@featureAppStore-networksLabel:Join existing networks`,
    networksLoading: $localize`:@@featureAppStore-networksLoading:Reading the networks of the server...`,
    networksUnavailable: $localize`:@@featureAppStore-networksUnavailable:The networks of the server could not be read (Containers add-on). Try again later.`,
    noNetworks: $localize`:@@featureAppStore-noNetworks:The server has no networks applications can join.`,
    networksSearch: $localize`:@@featureAppStore-networksSearch:Search networks`,
    networkMissing: $localize`:@@featureAppStore-networkMissing:Not found on the server`,
    networkProject: $localize`:@@featureAppStore-networkProject:Project`,
    networkInternal: $localize`:@@featureAppStore-networkInternal:internal`,
  };
  private readonly texts = computed(() => {
    if (!this.swarm()) return this.serverTexts;

    const address = this.entryServer()?.publicIpv4;

    return {
      ...this.serverTexts,
      hostPort: $localize`:@@featureAppStore-hostPortSwarm:Port on the servers`,
      kindService: $localize`:@@featureAppStore-kindServiceSwarm:The hostname of the entry server`,
      customHostnameHint: address
        ? $localize`:@@featureAppStore-customHostnameHintEntry:Point its A record to ${address}:address: (entry server).`
        : $localize`:@@featureAppStore-customHostnameHintSwarm:Point its A record to the entry server.`,
      serviceHostnameTaken: $localize`:@@featureAppStore-serviceHostnameTakenSwarm:The hostname of the entry server is used by another application.`,
      useInstalled: $localize`:@@featureAppStore-depInstalledSwarm:An installed application of this swarm`,
      noInstalled: $localize`:@@featureAppStore-depNoneInstalledSwarm:No matching application is installed in this swarm.`,
      networkMissing: $localize`:@@featureAppStore-networkMissingSwarm:Not found in the swarm`,
    };
  });

  get t(): typeof this.serverTexts {
    return this.texts();
  }

  text(value: Parameters<typeof appText>[0], fallback = ''): string {
    return appText(value, this.locale, fallback);
  }

  fields(): { store: AppEnvField[]; advanced: AppEnvField[] } {
    return visibleEnvFields(this.template(), this.values());
  }

  inputType(field: AppEnvField): string {
    if (field.secret || field.type === 'password') return 'password';

    if (field.type === 'integer') return 'number';

    if (field.type === 'email') return 'email';

    if (field.type === 'url') return 'url';

    return 'text';
  }

  placeholder(field: AppEnvField): string {
    if (field.generated) return this.installation() ? this.t.generatedKept : this.t.generatedHint;

    return field.defaultValue ?? '';
  }

  isRegenerating(key: string): boolean {
    return this.regenerate().includes(key);
  }

  toggleRegenerate(key: string, on: boolean): void {
    const list = this.regenerate();
    const index = list.indexOf(key);

    if (on && index < 0) list.push(key);

    if (!on && index >= 0) list.splice(index, 1);

    this.changed.emit();
  }

  // ---- Resources ----

  limitRows(): ResourceLimitsRow[] {
    return activeLimitRows(this.template(), this.bindings(), this.limits());
  }

  hostResources() {
    return hostWithout(this.hostOptions(), this.template(), this.installation());
  }

  withoutLimits(): boolean {
    const installation = this.installation();

    return !!installation && !installation.bindings.limits;
  }

  // ---- Access ----

  /** `5060` or `10000-10099`. */
  readonly portNumbers = portNumbers;

  port(name: string): { mode?: PortMode; hostPort?: number | null; address?: string | null } {
    const ports = (this.bindings().ports ??= {});

    return (ports[name] ??= {});
  }

  http(name: string): { enabled?: boolean; kind?: HostnameKind; grantId?: string; recordName?: string; fqdn?: string } {
    const http = (this.bindings().http ??= {});

    return (http[name] ??= { enabled: true });
  }

  dependency(name: string): { mode?: 'bundled' | 'app'; installationId?: string } {
    const dependencies = (this.bindings().dependencies ??= {});

    return (dependencies[name] ??= {});
  }

  /** The service hostname is free (or used by the installation being changed). */
  serviceHostnameFree(): boolean {
    const overview = this.overview();
    const usedBy = overview?.serviceHostnameUsedBy ?? null;

    return !!overview?.serviceFqdn && (!usedBy || usedBy === this.installation()?.name);
  }

  candidates(app: string): Array<{ id: string; label: string }> {
    return (this.overview()?.installations ?? [])
      .filter((installation) => installation.app === app && installation.id !== this.installation()?.id)
      .map((installation) => ({ id: installation.id, label: `${installation.name} (${installation.version})` }));
  }

  /** Addresses offered for a port (public ones only when the port is offered publicly) plus a kept unknown one. */
  addressOptions(port: AppTemplate['ports'][number]): Array<{ value: string; label: string }> {
    const options = addressOptionsFor(port, this.hostOptions()?.addresses ?? null).map((entry) => ({
      value: entry.address,
      label: `${entry.address} (${entry.interface}, ${this.addressKind(entry.kind)})`,
    }));
    const current = (this.port(port.name).address ?? '').trim();

    if (current && !options.some((option) => option.value === current)) {
      options.unshift({ value: current, label: `${current} (${this.t.addressMissing})` });
    }

    return options;
  }

  addressKind(kind: AppStoreAddressKind): string {
    return kind === 'interconnect'
      ? this.t.kindInterconnect
      : kind === 'private'
        ? this.t.kindPrivate
        : this.t.kindPublic;
  }

  /** Joinable networks of the server; networks the installation uses but the server no longer has stay listed. */
  networkItems(): FpcCheckPickerItem[] {
    const items: FpcCheckPickerItem[] = (this.hostOptions()?.networks ?? []).map((network) => ({
      id: network.name,
      label: network.name,
      hint:
        [
          network.project ? `${this.t.networkProject}: ${network.project}` : null,
          network.internal ? this.t.networkInternal : null,
        ]
          .filter(Boolean)
          .join(', ') || null,
      code: `${network.driver}, ${network.scope}`,
    }));

    for (const name of this.bindings().networks ?? []) {
      if (!items.some((item) => item.id === name))
        items.unshift({ id: name, label: name, hint: this.t.networkMissing });
    }

    return items;
  }

  selectedNetworks(): string[] {
    return this.bindings().networks ?? [];
  }

  setNetworks(names: string[]): void {
    this.bindings().networks = names.slice(0, 8);
    this.changed.emit();
  }

  grantLabel(grant: AppStoreAccessOverview['dnsGrants'][number]): string {
    const kind = grant.zoneKind === 'customer' ? this.t.zoneCustomer : this.t.zonePlatform;

    return `${grant.root} (${kind}${grant.zoneStatus === 'pending' ? `, ${this.t.zonePending}` : ''})`;
  }

  preview(name: string): string {
    const binding = this.http(name);
    const overview = this.overview();

    if (binding.kind === 'service') return overview?.serviceFqdn ?? '';

    if (binding.kind === 'custom') return binding.fqdn ?? '';

    if (binding.kind === 'random') return binding.fqdn || '';

    const grant = overview?.dnsGrants.find((candidate) => candidate.id === binding.grantId);
    const record = (binding.recordName ?? '').trim();

    return grant ? (record && record !== '@' ? `${record}.${grant.root}` : grant.root) : '';
  }
}
