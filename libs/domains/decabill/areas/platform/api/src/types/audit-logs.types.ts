/** What is written down about an action or a job. */
export interface AuditLogEntry {
  process: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  invoiceId?: string;
  offerId?: string;
  userId?: string;
  /** Connects entries of one process. Cut to 64 characters. */
  correlationId?: string;
  /** Ids and states. Never secrets. */
  context?: Record<string, unknown>;
}

export interface AuditLogRecord {
  id: string;
  process: string;
  level: string;
  message: string;
  invoiceId?: string;
  offerId?: string;
  userId?: string;
  context: Record<string, unknown>;
  createdAt: Date;
}

export interface AuditLogPage {
  items: AuditLogRecord[];
  total: number;
}
