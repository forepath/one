/** Who asks: a customer (`userId`), or an administrator or manager (`asAdmin`). */
export interface InterconnectCaller {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

export interface InterconnectNetworkInfo {
  id: string;
  userId: string;
  name: string;
  ipv4Cidr: string;
}

export interface InterconnectMemberInfo {
  memberId: string;
  networkId: string;
  itemId: string;
  address: string;
  status: 'waiting' | 'joining' | 'active' | 'failed' | 'leaving' | 'unreachable';
}

/** Ports an add-on uses between the servers that take part in the use. */
export interface InterconnectNetworkUsePort {
  protocol: 'tcp' | 'udp';
  portFrom: number;
  portTo: number;
}

/** Something another add-on runs on a network, for example a swarm. */
export interface InterconnectNetworkUse {
  networkId: string;
  module: string;
  ref: string;
  /** What customers see, for example `Swarm production`. */
  label: string;
  memberIds: string[];
  ports: InterconnectNetworkUsePort[];
}
