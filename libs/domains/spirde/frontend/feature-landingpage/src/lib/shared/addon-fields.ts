import type { PublicPlanBuilderAddonField } from '@forepath/decabill/frontend/data-access-portal';

/** Texts of the order fields of integrated add-ons in the page language; the API has them in English only. */
const FIELD_TEXTS: Record<string, { label: string; options: Record<string, string> }> = {
  UPDATES_DEFAULT_AUTOMATIC: {
    label: $localize`:@@featureSpirde-field-updates:Automatic updates`,
    options: {
      security: $localize`:@@featureSpirde-field-updates-security:Security updates`,
      all: $localize`:@@featureSpirde-field-updates-all:All updates`,
      off: $localize`:@@featureSpirde-field-updates-off:Off`,
    },
  },
};
/** Names of integrated add-ons that differ in the page language; a name an admin wrote stays as it is. */
const ADDON_NAMES: Record<string, string> = {
  Alerts: $localize`:@@featureSpirde-feature-alerts:Alerts`,
  Containers: $localize`:@@featureSpirde-addon-containers:Containers`,
  Network: $localize`:@@featureSpirde-addon-network:Network`,
};
/** Descriptions of integrated add-ons by their catalog text; a text an admin wrote stays as it is. */
const ADDON_DESCRIPTIONS: Record<string, string> = {
  'Alerts on server metrics and usage by email, webhook, Slack, Discord and Microsoft Teams.': $localize`:@@featureSpirde-addon-alerts-text:Alerts on server metrics and usage by email, webhook, Slack, Discord and Microsoft Teams.`,
  'ClamAV virus scanner: signature updates, on-demand and scheduled scans, quarantine.': $localize`:@@featureSpirde-addon-antivirus:ClamAV virus scanner: signature updates, on-demand and scheduled scans, quarantine.`,
  'Ready-made open source applications in a few clicks (Docker Compose, hostnames, generated secrets).': $localize`:@@featureSpirde-addon-apps:Ready-made open source applications in a few clicks (Docker Compose, hostnames, generated secrets).`,
  'Encrypted nightly backups to your own storage (S3, SFTP, FTPS, FTP, WebDAV) with restore.': $localize`:@@featureSpirde-addon-backups:Encrypted nightly backups to your own storage (S3, SFTP, FTPS, FTP, WebDAV) with restore.`,
  'Docker host insights: compose projects, containers, images, volumes and networks with usage, logs and actions.': $localize`:@@featureSpirde-addon-containers-text:Docker host insights: compose projects, containers, images, volumes and networks with usage, logs and actions.`,
  'Subdomains of offered zones and own domains with DNS record management.': $localize`:@@featureSpirde-addon-dns:Subdomains of offered zones and own domains with DNS record management.`,
  'Private networks between your servers and devices (mesh, hub and spoke, peering), encrypted by default.': $localize`:@@featureSpirde-addon-interconnect:Private networks between your servers and devices (mesh, hub and spoke, peering), encrypted by default.`,
  'Firewall rules, interfaces, addresses, routes, forwarding and NAT with automatic rollback.': $localize`:@@featureSpirde-addon-network-text:Firewall rules, interfaces, addresses, routes, forwarding and NAT with automatic rollback.`,
  'System updates: pending and security updates of apt, dnf, snap, flatpak and Homebrew, upgrades, packages, holds, automatic updates and reboots.': $localize`:@@featureSpirde-addon-updates:System updates: pending and security updates of apt, dnf, snap, flatpak and Homebrew, upgrades, packages, holds, automatic updates and reboots.`,
};

export function localizeAddonDescription(description: string): string {
  return ADDON_DESCRIPTIONS[description] ?? description;
}

export function localizeAddonName(name: string): string {
  return ADDON_NAMES[name] ?? name;
}

export function localizeAddonField(field: PublicPlanBuilderAddonField): PublicPlanBuilderAddonField {
  const texts = FIELD_TEXTS[field.key];

  return texts
    ? {
        ...field,
        label: texts.label,
        options: field.options.map(({ value, label }) => ({ value, label: texts.options[value] ?? label })),
      }
    : field;
}
