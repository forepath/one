export interface ProviderDocument {
  label: string;
  url: string;
}

export interface CloudProviderLegal {
  /** Provider id of the platform, as on the locations map. */
  id: string;
  name: string;
  /** Contracting company for customers in the European Union, and its country. */
  company: string;
  country: string;
  terms: ProviderDocument[];
  privacy: ProviderDocument[];
}

const TERMS = $localize`:@@featureSpirde-provider-doc-terms:Terms of service`;
const ACCEPTABLE_USE = $localize`:@@featureSpirde-provider-doc-use:Acceptable use policy`;
const PRIVACY = $localize`:@@featureSpirde-provider-doc-privacy:Privacy policy`;
const PROCESSING = $localize`:@@featureSpirde-provider-doc-dpa:Data processing agreement`;
const GERMANY = $localize`:@@featureSpirde-provider-country-de:Germany`;
const USA = $localize`:@@featureSpirde-provider-country-us:USA`;

/** Cloud providers Spirde servers can run on, with their own legal documents (German versions where they exist). */
export const CLOUD_PROVIDER_LEGAL: readonly CloudProviderLegal[] = [
  {
    id: 'hetzner',
    name: 'Hetzner',
    company: 'Hetzner Online GmbH',
    country: GERMANY,
    terms: [
      {
        label: TERMS,
        url: $localize`:@@featureSpirde-provider-url-hetzner-terms:https://www.hetzner.com/legal/terms-and-conditions/`,
      },
      {
        label: $localize`:@@featureSpirde-provider-doc-system:System policies`,
        url: $localize`:@@featureSpirde-provider-url-hetzner-system:https://www.hetzner.com/legal/system-policies/`,
      },
    ],
    privacy: [
      {
        label: PRIVACY,
        url: $localize`:@@featureSpirde-provider-url-hetzner-privacy:https://www.hetzner.com/legal/privacy-policy/`,
      },
      {
        label: PROCESSING,
        url: $localize`:@@featureSpirde-provider-url-hetzner-dpa:https://www.hetzner.com/AV/DPA_en.pdf`,
      },
    ],
  },
  {
    id: 'digital-ocean',
    name: 'DigitalOcean',
    company: 'DigitalOcean, LLC',
    country: USA,
    terms: [
      { label: TERMS, url: 'https://www.digitalocean.com/legal/terms-of-service-agreement' },
      { label: ACCEPTABLE_USE, url: 'https://www.digitalocean.com/legal/acceptable-use-policy' },
    ],
    privacy: [
      { label: PRIVACY, url: 'https://www.digitalocean.com/legal/privacy-policy' },
      { label: PROCESSING, url: 'https://www.digitalocean.com/legal/data-processing-agreement' },
    ],
  },
  {
    id: 'vultr',
    name: 'Vultr',
    company: 'The Constant Company, LLC',
    country: USA,
    terms: [
      { label: TERMS, url: 'https://www.vultr.com/legal/tos/' },
      { label: ACCEPTABLE_USE, url: 'https://www.vultr.com/legal/use-policy/' },
    ],
    privacy: [
      { label: PRIVACY, url: 'https://www.vultr.com/legal/privacy/' },
      {
        label: $localize`:@@featureSpirde-provider-doc-gdpr:GDPR information`,
        url: 'https://www.vultr.com/legal/eea-gdpr-privacy/',
      },
    ],
  },
  {
    id: 'linode',
    name: 'Akamai',
    company: 'Akamai Technologies, Inc.',
    country: USA,
    terms: [
      {
        label: $localize`:@@featureSpirde-provider-doc-msa:Master services agreement`,
        url: 'https://www.linode.com/legal/msa/',
      },
      { label: ACCEPTABLE_USE, url: 'https://www.linode.com/legal-aup/' },
    ],
    privacy: [
      { label: PRIVACY, url: 'https://www.akamai.com/legal/privacy-statement' },
      {
        label: PROCESSING,
        url: 'https://www.akamai.com/site/en/documents/corporate/akamai-data-protection-addendum.pdf',
      },
    ],
  },
  {
    id: 'aws',
    name: 'AWS',
    company: 'Amazon Web Services EMEA SARL',
    country: $localize`:@@featureSpirde-provider-country-lu:Luxembourg`,
    terms: [
      {
        label: $localize`:@@featureSpirde-provider-doc-customer:Customer agreement`,
        url: $localize`:@@featureSpirde-provider-url-aws-terms:https://aws.amazon.com/agreement/`,
      },
      {
        label: $localize`:@@featureSpirde-provider-doc-service:Service terms`,
        url: $localize`:@@featureSpirde-provider-url-aws-service:https://aws.amazon.com/service-terms/`,
      },
      { label: ACCEPTABLE_USE, url: $localize`:@@featureSpirde-provider-url-aws-use:https://aws.amazon.com/aup/` },
    ],
    privacy: [
      { label: PRIVACY, url: $localize`:@@featureSpirde-provider-url-aws-privacy:https://aws.amazon.com/privacy/` },
      { label: PROCESSING, url: 'https://d1.awsstatic.com/legal/aws-gdpr/AWS_GDPR_DPA.pdf' },
    ],
  },
  {
    id: 'azure',
    name: 'Azure',
    company: 'Microsoft Ireland Operations Limited',
    country: $localize`:@@featureSpirde-provider-country-ie:Ireland`,
    terms: [
      {
        label: $localize`:@@featureSpirde-provider-doc-azure:Legal information`,
        url: $localize`:@@featureSpirde-provider-url-azure-terms:https://azure.microsoft.com/en-us/support/legal/`,
      },
      {
        label: $localize`:@@featureSpirde-provider-doc-product:Product terms`,
        url: 'https://www.microsoft.com/licensing/terms/',
      },
    ],
    privacy: [
      {
        label: PRIVACY,
        url: $localize`:@@featureSpirde-provider-url-azure-privacy:https://www.microsoft.com/en-us/privacy/privacystatement`,
      },
      {
        label: PROCESSING,
        url: 'https://www.microsoft.com/licensing/docs/view/Microsoft-Products-and-Services-Data-Protection-Addendum-DPA',
      },
    ],
  },
  {
    id: 'dataforest',
    name: 'dataforest',
    company: 'dataforest GmbH',
    country: GERMANY,
    terms: [{ label: TERMS, url: 'https://cloud.dataforest.net/en/terms-and-conditions' }],
    privacy: [{ label: PRIVACY, url: 'https://cloud.dataforest.net/en/privacy-policy' }],
  },
];
