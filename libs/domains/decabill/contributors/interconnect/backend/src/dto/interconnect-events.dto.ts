import { IsArray, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

export class InterconnectNetworkPayload {
  @IsUUID()
  networkId!: string;

  @IsString()
  name!: string;
}

export class InterconnectNetworkUpdatedPayload extends InterconnectNetworkPayload {
  /** Names of the changed fields. */
  @IsArray()
  @IsString({ each: true })
  changes!: string[];
}

/** A server or a device in a network. */
export class InterconnectMemberPayload {
  @IsUUID()
  networkId!: string;

  @IsUUID()
  memberId!: string;

  @IsIn(['server', 'external'])
  kind!: 'server' | 'external';

  /** Only for servers. */
  @IsOptional()
  @IsUUID()
  subscriptionId?: string | null;

  /** Only for servers. */
  @IsOptional()
  @IsUUID()
  itemId?: string | null;

  /** Only when the setup failed. */
  @IsOptional()
  @IsString()
  errorMessage?: string | null;
}

/** A link between two members. */
export class InterconnectLinkPayload {
  @IsUUID()
  networkId!: string;

  @IsUUID()
  linkId!: string;

  @IsUUID()
  memberAId!: string;

  @IsUUID()
  memberBId!: string;

  @IsString()
  interfaceName!: string;

  @IsString()
  transport!: string;

  @IsOptional()
  @IsUUID()
  subscriptionId?: string | null;

  @IsOptional()
  @IsUUID()
  itemId?: string | null;
}

/** A peering of a network with one of somebody else. Never the invitation itself. */
export class InterconnectPeeringPayload {
  @IsUUID()
  peeringId!: string;

  @IsUUID()
  networkId!: string;

  /** Only once it was accepted. */
  @IsOptional()
  @IsUUID()
  peerNetworkId?: string | null;
}
