import { type ContributionType, defineContributionType } from '@forepath/shared/backend/util-contributors';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { CloudProviderError } from './cloud-provider.error';
import type {
  CloudArchitecture,
  CloudClientOptions,
  CloudProviderClient,
  CreateCloudServerInput,
} from './cloud-provider.types';

/** One value that is needed to sign in at the cloud. */
export interface CloudCredential {
  /** Name of the environment variable, which is also its name in settings and in stored credentials. */
  readonly key: string;
  /** Name of the value in the constructor of the client. */
  readonly name: string;
  readonly label: string;
  readonly secret: boolean;
  readonly maxLength?: number;
}

/** A value of the plan that only this cloud knows. */
export interface CloudProviderPlanSetting {
  /** Which value of a new server it sets. */
  readonly input: 'diskSizeGb' | 'securityGroupId' | 'subnetId';
  readonly type: 'number' | 'string';
  readonly description: string;
  readonly default?: number | string;
  /** It names something in one account, so it does not count for servers in accounts of customers. */
  readonly perAccount?: boolean;
}

/** A cloud with its client. What a product offers with it is up to the product. */
export interface CloudProvider {
  /** Created per account with the credentials under their `name`. */
  readonly client: new (credentials: never, options?: CloudClientOptions) => CloudProviderClient;
  readonly credentials: readonly CloudCredential[];
  /** ISO 4217 currency of the catalog prices. */
  readonly currency: string;
  readonly defaults: {
    readonly location: string;
    readonly serverType: string;
    /** Image if nobody chooses one, without it the product decides. */
    readonly image?: string;
  };
  /** Names of the locations by id, for when the cloud cannot be asked. Plans only accept these. */
  readonly locations: Readonly<Record<string, string>>;
  /** The public address is assigned after the server was created. */
  readonly assignsPublicIpLate?: boolean;
  /** Servers can only change to a larger type. */
  readonly growsOnly?: boolean;
  /** Images by canonical id (`ubuntu-26.04`), for when the cloud cannot be asked. */
  readonly fallbackImages?: {
    readonly ids: readonly string[];
    readonly architectures: readonly CloudArchitecture[];
  };
  /** What the location of a server is called in plans, `region` without it. */
  readonly locationSetting?: 'location' | 'region';
  /** Server types and prices are the same everywhere, or the list without a location has them all. */
  readonly hasOneCatalog?: boolean;
  /** Servers of one account can reach each other over their private addresses. */
  readonly sharesPrivateNetwork?: boolean;
  readonly planSettings?: Readonly<Record<string, CloudProviderPlanSetting>>;
}

const VARIABLE_NAME = /^[A-Z][A-Z0-9_]{2,63}$/;

/** A cloud that both products can use: `contributes: [cloudProvider({ client: VultrClient, … })]`. */
export const cloudProvider: ContributionType<CloudProvider> = defineContributionType<CloudProvider>({
  id: 'shared.cloud-provider',
  validate: ({ client, credentials, defaults, locations }) => {
    if (typeof client !== 'function') return 'it has no client';

    if (!credentials?.length) return 'it names no credentials';

    const wrong = credentials.find(({ key }) => !VARIABLE_NAME.test(key));

    if (wrong) return `"${wrong.key}" is no name for an environment variable`;

    return locations?.[defaults?.location] ? null : `its location "${defaults?.location}" is not in the list`;
  },
});

/** Client for one account. Exactly the given values are used; nothing is read from the environment. */
export function createCloudProviderClient(
  provider: Pick<CloudProvider, 'client' | 'credentials'>,
  values: Readonly<Record<string, string | undefined>>,
  options?: CloudClientOptions,
): CloudProviderClient {
  const credentials = Object.fromEntries(
    provider.credentials.map(({ key, name }) => {
      const value = values[key]?.trim();

      if (!value) throw new CloudProviderError('credentials', `${key} is not set`);

      return [name, value];
    }),
  );

  return new provider.client(credentials as never, options);
}

/** The credentials as settings of the whole installation. */
export function cloudCredentialSettings(
  { credentials }: Pick<CloudProvider, 'credentials'>,
  place: Pick<SettingDefinition, 'category' | 'group'>,
): SettingDefinition[] {
  return credentials.map(({ key, secret, maxLength }) => ({
    ...place,
    key,
    type: secret ? 'secret' : 'string',
    scope: 'global',
    ...(maxLength ? { maxLength } : {}),
  }));
}

/** The values of a plan that belong to this cloud, as input for a new server. */
export function cloudPlanInput(
  { planSettings = {} }: Pick<CloudProvider, 'planSettings'>,
  plan: Readonly<Record<string, unknown>>,
): Pick<CreateCloudServerInput, CloudProviderPlanSetting['input']> {
  return Object.fromEntries(
    Object.entries(planSettings).map(([name, { input }]) => {
      const value = plan[name];

      return [input, input !== 'diskSizeGb' && typeof value === 'number' ? String(value) : value];
    }),
  );
}
