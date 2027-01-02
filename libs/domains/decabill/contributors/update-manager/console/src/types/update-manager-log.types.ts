/** Kinds of highlighted text in the output of a task (CSS class `update-manager-run__log--<kind>`). */
export type UpdateManagerLogTokenKind =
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

export interface UpdateManagerLogToken {
  kind: UpdateManagerLogTokenKind;
  text: string;
}
