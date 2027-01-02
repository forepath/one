/**
 * Who looks at a link: the members of the viewer's network (or service) and whether the viewer may change peering
 * links. Without a view (administrators) every field is returned.
 */
export interface InterconnectLinkView {
  /** Members of the viewer (its network's members, or the memberships of the viewed service). */
  localMemberIds: ReadonlySet<string>;
  /** Network of the viewer's end (peering links belong to the inviting network A). */
  networkIdOf: (memberId: string) => string | null;
  /** Network A of each peering (the inviting side manages the peering link). */
  peeringWriterNetworkId?: (peeringId: string) => string | null;
}
