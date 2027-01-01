export interface FpcComment {
  readonly id: string;
  readonly createdAt: string | Date;
  /** Name or address. Empty if it is not known. */
  readonly author?: string | null;
  readonly body: string;
}
