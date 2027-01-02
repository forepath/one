import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcCheckPickerComponent,
  type FpcCheckPickerItem,
  FpcCollapsibleCardComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { appText, portModeLabels, swarmPortModeLabels } from '../../labels/app-store-catalog.labels';
import type {
  AppBindingsRequest,
  AppInstallation,
  AppStoreAccessOverview,
  AppStoreAddressKind,
  AppStoreHostOptions,
  AppStoreWebEntryServer,
  AppTemplate,
  HostnameKind,
  PortMode,
} from '../../types/application-store.types';
import { addressOptionsFor, portNumbers } from '../../utils/app-install-form.utils';

/** Web addresses, ports, dependencies and networks. Edits the given `bindings` in place and emits `changed`. */
@Component({
  selector: 'decabill-app-install-access',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcCheckPickerComponent,
    FpcCollapsibleCardComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
  ],
  templateUrl: './app-install-access.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallAccessComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly template = input.required<AppTemplate>();

  readonly overview = input<AppStoreAccessOverview | null>(null);

  /** The application runs in a swarm: other words, and web addresses lead to its entry server. */
  readonly swarm = input(false);

  readonly entryServer = input<AppStoreWebEntryServer | null>(null);

  /** Addresses and networks of the server (null while loading). */
  readonly hostOptions = input<AppStoreHostOptions | null>(null);

  readonly bindings = input.required<AppBindingsRequest>();

  /** Installation being changed: its own hostname is free. */
  readonly installation = input<AppInstallation | null>(null);

  readonly changed = output<void>();

  readonly portModes = computed(() => (this.swarm() ? swarmPortModeLabels() : portModeLabels()));

  private readonly serverTexts = {
    ports: $localize`:@@application-store-sectionPorts:Ports`,
    portMode: $localize`:@@application-store-portMode:Reachable from`,
    hostPort: $localize`:@@application-store-hostPort:Port on the server`,
    address: $localize`:@@application-store-portAddressLabel:Address`,
    chooseAddress: $localize`:@@application-store-chooseAddress:Choose an address`,
    addressesLoading: $localize`:@@application-store-addressesLoading:Reading the addresses of the server...`,
    addressesUnavailable: $localize`:@@application-store-addressesUnavailable:The addresses of the server could not be read (Network add-on). Try again later.`,
    noAddresses: $localize`:@@application-store-noAddresses:The server has no address this port can be published on. Public addresses are only offered for ports the application allows publicly.`,
    addressMissing: $localize`:@@application-store-addressMissing:not found on the server`,
    kindInterconnect: $localize`:@@application-store-addressInterconnect:Interconnect`,
    kindPrivate: $localize`:@@application-store-addressPrivate:private`,
    kindPublic: $localize`:@@application-store-addressPublic:public`,
    hostnames: $localize`:@@application-store-sectionHostnames:Web address`,
    httpEnabled: $localize`:@@application-store-httpEnabled:Publish over HTTPS`,
    hostnameKind: $localize`:@@application-store-hostnameKind:Hostname`,
    kindService: $localize`:@@application-store-kindService:The service's hostname`,
    kindRandom: $localize`:@@application-store-kindRandom:A random address`,
    randomHint: $localize`:@@application-store-randomHint:A generated address like calm-otter-7jrxg under the platform's domain, with its DNS record. It is assigned when the application is installed.`,
    zonePlatform: $localize`:@@application-store-zonePlatform:platform domain`,
    zoneCustomer: $localize`:@@application-store-zoneCustomer:own domain`,
    zonePending: $localize`:@@application-store-zonePending:not delegated yet`,
    kindDns: $localize`:@@application-store-kindDns:A domain of the DNS add-on`,
    kindCustom: $localize`:@@application-store-kindCustom:My own hostname`,
    domain: $localize`:@@application-store-domain:Domain`,
    recordName: $localize`:@@application-store-recordName:Name`,
    recordNameHint: $localize`:@@application-store-recordNameHint:Leave empty to use the domain itself.`,
    customHostname: $localize`:@@application-store-customHostname:Hostname`,
    customHostnameHint: $localize`:@@application-store-customHostnameHint:Point its A record to the server.`,
    serviceHostnameTaken: $localize`:@@application-store-serviceHostnameTaken:The service's hostname is used by another application.`,
    dependencies: $localize`:@@application-store-sectionDependencies:Uses`,
    bundled: $localize`:@@application-store-depBundled:Included in this application`,
    useInstalled: $localize`:@@application-store-depInstalled:An installed application of this service`,
    noInstalled: $localize`:@@application-store-depNoneInstalled:No matching application is installed on this service.`,
    installation: $localize`:@@application-store-depInstallation:Application`,
    networks: $localize`:@@application-store-sectionNetworks:Docker networks`,
    networksLabel: $localize`:@@application-store-networksLabel:Join existing networks`,
    networksLoading: $localize`:@@application-store-networksLoading:Reading the networks of the server...`,
    networksUnavailable: $localize`:@@application-store-networksUnavailable:The networks of the server could not be read (Containers add-on). Try again later.`,
    noNetworks: $localize`:@@application-store-noNetworks:The server has no networks applications can join.`,
    networksSearch: $localize`:@@application-store-networksSearch:Search networks`,
    networkMissing: $localize`:@@application-store-networkMissing:Not found on the server`,
    networkProject: $localize`:@@application-store-networkProject:Project`,
    networkInternal: $localize`:@@application-store-networkInternal:internal`,
  };

  private readonly texts = computed(() => {
    if (!this.swarm()) return this.serverTexts;

    const address = this.entryServer()?.publicIpv4;

    return {
      ...this.serverTexts,
      hostPort: $localize`:@@application-store-hostPortSwarm:Port on the servers`,
      kindService: $localize`:@@application-store-kindServiceSwarm:The hostname of the entry server`,
      customHostnameHint: address
        ? $localize`:@@application-store-customHostnameHintEntry:Point its A record to ${address}:address: (entry server).`
        : $localize`:@@application-store-customHostnameHintSwarm:Point its A record to the entry server.`,
      serviceHostnameTaken: $localize`:@@application-store-serviceHostnameTakenSwarm:The hostname of the entry server is used by another application.`,
      useInstalled: $localize`:@@application-store-depInstalledSwarm:An installed application of this swarm`,
      noInstalled: $localize`:@@application-store-depNoneInstalledSwarm:No matching application is installed in this swarm.`,
      networkMissing: $localize`:@@application-store-networkMissingSwarm:Not found in the swarm`,
    };
  });

  /** `5060` or `10000-10099`. */
  readonly portNumbers = portNumbers;

  get t(): typeof this.serverTexts {
    return this.texts();
  }

  text(value: Parameters<typeof appText>[0], fallback = ''): string {
    return appText(value, this.locale, fallback);
  }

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
