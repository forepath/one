export const FilterDirection = {
  /** Only messages from the user to the agent. */
  INCOMING: 'incoming',
  /** Only messages from the agent to the user. */
  OUTGOING: 'outgoing',
  BIDIRECTIONAL: 'bidirectional',
} as const;
export type FilterDirection = (typeof FilterDirection)[keyof typeof FilterDirection];
