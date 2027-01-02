/** Kinds of highlighted log text (CSS class `<prefix>--<kind>`, colours from the `log-token-colors` mixin). */
export type LogTokenKind =
  | 'text'
  | 'timestamp'
  | 'error'
  | 'warn'
  | 'info'
  | 'debug'
  | 'method'
  | 'status-ok'
  | 'status-redirect'
  | 'status-client'
  | 'status-server'
  | 'ip'
  | 'string';

export interface LogToken {
  kind: LogTokenKind;
  text: string;
}
