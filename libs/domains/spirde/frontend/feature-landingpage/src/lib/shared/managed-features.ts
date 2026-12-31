import type { SpirdeModule } from './module-grid/module-grid.component';

/** What every managed server comes with or can add. Only features the platform has today. */
export const MANAGED_FEATURES = {
  monitoring: {
    visual: 'monitoring',
    included: true,
    icon: 'activity',
    title: $localize`:@@featureSpirde-feature-monitoring:Monitoring`,
    text: $localize`:@@featureSpirde-feature-monitoring-text:CPU, network, disk and container usage as charts, from the last hour to the last 30 days, right next to the service.`,
  },
  updates: {
    visual: 'updates',
    addon: 'update-manager',
    icon: 'arrow-repeat',
    title: $localize`:@@featureSpirde-feature-updates:Updates`,
    text: $localize`:@@featureSpirde-feature-updates-text:Pending and security updates at a glance, automatic updates on your schedule, held packages and a notice when a restart is needed.`,
  },
  antivirus: {
    visual: 'antivirus',
    addon: 'antivirus',
    icon: 'shield-check',
    title: $localize`:@@featureSpirde-feature-antivirus:Antivirus`,
    text: $localize`:@@featureSpirde-feature-antivirus-text:ClamAV with automatic signature updates, scheduled scans, findings and quarantine.`,
  },
  backups: {
    visual: 'backups',
    addon: 'backup-manager',
    icon: 'cloud-arrow-up',
    title: $localize`:@@featureSpirde-feature-backups:Backups`,
    text: $localize`:@@featureSpirde-feature-backups-text:Encrypted every night to storage of your choice, such as S3 or SFTP. Bring back single files, applications or the entire server yourself.`,
  },
  network: {
    visual: 'network',
    addon: 'network-manager',
    icon: 'bricks',
    title: $localize`:@@featureSpirde-feature-network:Firewall and network`,
    text: $localize`:@@featureSpirde-feature-network-text:Firewall rules, interfaces and routes in the browser. If a change locks the server out, it restores the previous state by itself.`,
  },
  apps: {
    visual: 'apps',
    addon: 'application-store',
    icon: 'grid',
    title: $localize`:@@featureSpirde-feature-apps:Applications`,
    text: $localize`:@@featureSpirde-feature-apps-text:Install open source software with a few clicks, with generated passwords, HTTPS and updates from a signed catalog.`,
  },
  containers: {
    visual: 'containers',
    addon: 'container-manager',
    icon: 'box-seam',
    title: $localize`:@@featureSpirde-feature-containers:Containers`,
    text: $localize`:@@featureSpirde-feature-containers-text:Every Docker project, image, volume and network of the server, with logs, usage history and the actions you need.`,
  },
  dns: {
    visual: 'dns',
    addon: 'dns-manager',
    icon: 'signpost-split',
    title: $localize`:@@featureSpirde-feature-dns:DNS`,
    text: $localize`:@@featureSpirde-feature-dns-text:Manage the records of your services and your own domains in the same place as your servers, also in your own DNS account.`,
  },
  domains: {
    visual: 'domains',
    serviceType: 'domain',
    icon: 'globe2',
    title: $localize`:@@featureSpirde-feature-domains:Domains`,
    text: $localize`:@@featureSpirde-feature-domains-text:Register, transfer and renew domains in the same portal as your servers. The DNS zone is set up with them, and you can connect your own registrar account.`,
  },
  interconnect: {
    visual: 'interconnect',
    addon: 'interconnect',
    icon: 'diagram-3',
    title: $localize`:@@featureSpirde-feature-interconnect:Interconnect`,
    text: $localize`:@@featureSpirde-feature-interconnect-text:Encrypted private networks between your servers, across providers and regions, and to your office.`,
  },
} satisfies Record<string, SpirdeModule>;
