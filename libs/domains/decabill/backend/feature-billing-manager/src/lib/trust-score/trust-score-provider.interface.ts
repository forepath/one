import type { CustomerTrustScoreFactor, TrustScoreSubject, TrustSubjectKind } from './trust-score.types';

export interface TrustScoreProvider {
  id: string;
  /** Profile kinds the provider evaluates; defaults to `['customer']` (providers written before other kinds existed). */
  kinds?: readonly TrustSubjectKind[];
  /**
   * `subjectKey` is the account id for customers and employees and the profile id for suppliers (no account);
   * `subject` carries the full reference.
   */
  evaluate(subjectKey: string, subject?: TrustScoreSubject): Promise<CustomerTrustScoreFactor[]>;
}
