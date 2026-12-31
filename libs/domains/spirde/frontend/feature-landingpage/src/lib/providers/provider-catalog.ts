import { cityLabel } from '../locations/city-label';
import { countSites, MAP_PROVIDERS, mapSites, type MapProvider } from '../locations/datacenter-map';

export type ProviderCategoryId = 'servers' | 'domains' | 'dns' | 'backups';

export interface ProviderEntry {
  id: string;
  name: string;
  /** Primary colour of the provider's brand; none for protocols. */
  color?: string;
  text: string;
  note?: string;
  /** Has locations and certificates to link to. */
  hasLocations?: boolean;
}

export interface ProviderCategory {
  id: ProviderCategoryId;
  icon: string;
  label: string;
  text: string;
  link: { label: string; routerLink: string; fragment: string };
  entries: readonly ProviderEntry[];
}

/** Server providers without smaller sizes for an existing server (`supportsServerTypeDowngrade` in the billing backend). */
const GROW_ONLY: ReadonlySet<string> = new Set(['vultr', 'dataforest']);

/**
 * What the platform works with out of the box, by category. Servers come from the locations map; registrars are the
 * provider modules of the kind `domain`, DNS follows the built-in providers of the `DnsProviderFactory` and backup
 * storage the `BACKUP_TARGET_TYPES` of the billing backend.
 */
export function providerCategories(locale: string): readonly ProviderCategory[] {
  return [
    {
      id: 'servers',
      icon: 'hdd-stack',
      label: $localize`:@@featureSpirde-providers-servers:Servers`,
      text: $localize`:@@featureSpirde-providers-servers-text:Where your server runs. We bring it, or you connect your own account with the provider.`,
      link: {
        label: $localize`:@@featureSpirde-providers-servers-link:See all locations`,
        routerLink: '/locations',
        fragment: 'map',
      },
      entries: MAP_PROVIDERS.map((provider) => ({
        ...provider,
        text: locationSummary(provider, locale),
        note: GROW_ONLY.has(provider.id)
          ? $localize`:@@featureSpirde-providers-grow-only:Servers can be made larger later, but not smaller.`
          : undefined,
        hasLocations: true,
      })),
    },
    {
      id: 'domains',
      icon: 'globe2',
      label: $localize`:@@featureSpirde-providers-domains:Domains`,
      text: $localize`:@@featureSpirde-providers-domains-text:Where your domains are registered. Register new ones, bring existing ones, or connect your own account with the registrar.`,
      link: {
        label: $localize`:@@featureSpirde-providers-domains-link:More about domains`,
        routerLink: '/domains',
        fragment: 'endings',
      },
      entries: [
        {
          id: 'opensrs',
          name: 'OpenSRS',
          color: '#00a1de',
          text: $localize`:@@featureSpirde-providers-opensrs:A registrar of the Tucows group with a very wide choice of endings.`,
        },
        {
          id: 'dynadot',
          name: 'Dynadot',
          color: '#2b6cb0',
          text: $localize`:@@featureSpirde-providers-dynadot:A registrar from the United States for the common international endings.`,
        },
        {
          id: 'resellerinterface',
          name: 'ResellerInterface',
          color: '#e2001a',
          text: $localize`:@@featureSpirde-providers-resellerinterface:A registrar from Germany, also for .de domains.`,
        },
        {
          id: 'cloudflare-registrar',
          name: 'Cloudflare Registrar',
          color: '#f38020',
          text: $localize`:@@featureSpirde-providers-cloudflare-registrar:Domains together with their DNS at Cloudflare.`,
        },
      ],
    },
    {
      id: 'dns',
      icon: 'signpost-split',
      label: $localize`:@@featureSpirde-providers-dns:DNS`,
      text: $localize`:@@featureSpirde-providers-dns-text:Where the records of your domains are kept. You can connect your own account here too.`,
      link: {
        label: $localize`:@@featureSpirde-providers-dns-link:More about DNS`,
        routerLink: '/features',
        fragment: 'network',
      },
      entries: [
        {
          id: 'cloudflare',
          name: 'Cloudflare',
          color: '#f38020',
          text: $localize`:@@featureSpirde-providers-cloudflare:Add new domains or connect the ones you already have there.`,
        },
        {
          id: 'registrars',
          name: $localize`:@@featureSpirde-providers-registrar-dns:The name servers of your registrar`,
          text: $localize`:@@featureSpirde-providers-registrar-dns-text:For domains registered at OpenSRS, Dynadot or ResellerInterface.`,
        },
      ],
    },
    {
      id: 'backups',
      icon: 'cloud-arrow-up',
      label: $localize`:@@featureSpirde-providers-backups:Backup storage`,
      text: $localize`:@@featureSpirde-providers-backups-text:Where your encrypted backups go. You bring the storage, and any provider that speaks one of these protocols will do.`,
      link: {
        label: $localize`:@@featureSpirde-providers-backups-link:More about backups`,
        routerLink: '/features',
        fragment: 'operation',
      },
      entries: [
        {
          id: 's3',
          name: 'S3',
          text: $localize`:@@featureSpirde-providers-s3:Object storage, from the large clouds to your own.`,
        },
        {
          id: 'sftp',
          name: 'SFTP',
          text: $localize`:@@featureSpirde-providers-sftp:File transfer over SSH, for example to another server.`,
        },
        {
          id: 'ftps',
          name: 'FTPS',
          text: $localize`:@@featureSpirde-providers-ftps:FTP over an encrypted connection.`,
        },
        {
          id: 'ftp',
          name: 'FTP',
          text: $localize`:@@featureSpirde-providers-ftp:The backup is encrypted, the connection is not. Only for networks you trust.`,
        },
        {
          id: 'webdav',
          name: 'WebDAV',
          text: $localize`:@@featureSpirde-providers-webdav:Online storage such as Nextcloud.`,
        },
      ],
    },
  ];
}

/** `6 cities in 4 countries`, or the place itself when there is only one. */
function locationSummary(provider: MapProvider, locale: string): string {
  const sites = mapSites([provider]);

  if (sites.length === 1) {
    return cityLabel(sites[0].city, locale);
  }

  const { cities, countries } = countSites([provider]);

  return $localize`:@@featureSpirde-providers-places:${cities}:CITIES: cities in ${countries}:COUNTRIES: countries`;
}
