export const CollectionCaseOutcome = {
  /** The claim was collected in full. */
  RECOVERED: 'recovered',
  /** Part was collected; the rest was written off. */
  PARTIALLY_RECOVERED: 'partially_recovered',
  /** Nothing (more) could be collected; the open balance was written off. */
  UNCOLLECTIBLE: 'uncollectible',
  /** Withdrawn from the agency (e.g. settled directly, disputed, handed over by mistake). */
  WITHDRAWN: 'withdrawn',
} as const;

export type CollectionCaseOutcome = (typeof CollectionCaseOutcome)[keyof typeof CollectionCaseOutcome];
