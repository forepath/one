/** What a provider publishes about its standards, and where. Read on the linked pages in December 2026. */
export interface ProviderEvidence {
  scope: string;
  url: string;
}

/** By the provider id of the map. ISO/IEC 27001 is published for the company or for the data centers it uses. */
export const PROVIDER_EVIDENCE: Readonly<Record<string, ProviderEvidence>> = {
  hetzner: {
    scope: $localize`:@@featureSpirde-dc-proof-hetzner:ISO/IEC 27001 for Hetzner Online and Hetzner Finland`,
    url: 'https://www.hetzner.com/unternehmen/zertifizierung/',
  },
  'digital-ocean': {
    scope: $localize`:@@featureSpirde-dc-proof-do:List of certificates for each data center, including ISO/IEC 27001, and SOC 2 Type II for the company`,
    url: 'https://www.digitalocean.com/trust/certification-reports',
  },
  vultr: {
    scope: $localize`:@@featureSpirde-dc-proof-vultr:ISO/IEC 27001, 27017 and 27018, and SOC 2`,
    url: 'https://www.vultr.com/legal/compliance/',
  },
  linode: {
    scope: $localize`:@@featureSpirde-dc-proof-akamai:ISO/IEC 27001 including the cloud formerly called Linode, and SOC 2`,
    url: 'https://www.akamai.com/legal/compliance',
  },
  aws: {
    scope: $localize`:@@featureSpirde-dc-proof-aws:ISO/IEC 27001, 27017 and 27018, and SOC 2`,
    url: 'https://aws.amazon.com/compliance/iso-27001-faqs/',
  },
  azure: {
    scope: $localize`:@@featureSpirde-dc-proof-azure:ISO/IEC 27001 and SOC 2`,
    url: 'https://learn.microsoft.com/azure/compliance/offerings/offering-iso-27001',
  },
  dataforest: {
    scope: $localize`:@@featureSpirde-dc-proof-dataforest:ISO/IEC 27001 for the data center maincubes FRA01`,
    url: 'https://www.maincubes.com/wp-content/uploads/2026/11/ISO-27001-Certificate-EN.pdf',
  },
};
