export interface ListeningPort {
  protocol: 'tcp' | 'udp';
  port: number;
  /** Local address without zone; empty: every address. */
  address: string;
}

export interface ProjectStatus {
  total: number;
  running: number;
  unhealthy: number;
  starting: number;
}
