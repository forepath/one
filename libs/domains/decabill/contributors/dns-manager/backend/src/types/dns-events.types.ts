/** A change of a record, without its content. */
export interface DnsRecordChange {
  /** Null: changed on the Domains page, not through a service. */
  readonly subscriptionId: string | null;
  readonly grantId: string | null;
  readonly zoneId: string;
  readonly recordId: string;
  readonly recordType: string;
  readonly name: string;
  readonly actor: 'admin' | 'customer';
}
