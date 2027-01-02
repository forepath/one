/**
 * For add-ons that run something over networks, see `setUse` of the api. They take a server out in order before it
 * loses its networks, because its service ends. The service ends in any case, also when this fails.
 */
export interface InterconnectUseRelease {
  releaseServer(itemId: string): Promise<void>;
}
