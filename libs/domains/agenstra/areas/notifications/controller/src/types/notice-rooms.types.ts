/** Whom the rooms of a notice mean. */
export interface NoticeRooms {
  readonly userIds: readonly string[];
  readonly workspaceIds: readonly string[];
  readonly staff: boolean;
}
