/** Lane of an `fpc-lane-board`, for example a status. */
export interface FpcLane {
  readonly id: string;
  readonly label: string;
}

/** A card was dropped on another lane. Never sent for its own lane. */
export interface FpcLaneMoveEvent<T = unknown> {
  readonly row: T;
  readonly fromLane: string;
  readonly toLane: string;
}
