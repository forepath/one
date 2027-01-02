/** State of a service the Update Manager notices compare (stored summary before / after a collect). */
export interface UpdateManagerNoticeState {
  securityCount: number;
  rebootRequired: boolean;
}
