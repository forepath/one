export interface CreatedResources {
  region: string;
  token: string;
  instanceId?: string;
  interfaceIds?: string[];
  allocationId?: string;
  groupId?: string;
}

/** What every client of the SDK gets. */
export interface AwsClientConfig {
  region: string;
  endpoint: string;
  credentials: { accessKeyId: string; secretAccessKey: string };
  maxAttempts: number;
  requestHandler: { connectionTimeout: number; requestTimeout: number };
}

export interface AwsRegionPrices {
  /** USD per hour by instance type. */
  instances: Record<string, number>;
  /** USD per GB and month of gp3 storage. */
  storage: number | null;
}

export interface AwsPriceListItem {
  product?: { attributes?: Record<string, string> };
  terms?: {
    OnDemand?: Record<
      string,
      { priceDimensions?: Record<string, { unit?: string; pricePerUnit?: Record<string, string> }> }
    >;
  };
}
