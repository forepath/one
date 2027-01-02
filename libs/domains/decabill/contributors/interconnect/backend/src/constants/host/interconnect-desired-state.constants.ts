/** Owner ref of host-wide openings. */
export const INTERCONNECT_HOST_REF = 'host';

/** Route metric of the peer host routes; transit routes via hubs start above. */
export const INTERCONNECT_PEER_ROUTE_METRIC = 10;
export const INTERCONNECT_TRANSIT_ROUTE_METRIC = 200;
/** Metric the overlay addresses of linked members are redistributed with (dynamic mode). */
export const INTERCONNECT_ADDRESS_ANNOUNCE_METRIC = 100;

/** OSPFv2 multicast groups (AllSPFRouters, AllDRouters), allowed on dynamic mesh links. */
export const OSPF_MULTICAST_V4 = ['224.0.0.5/32', '224.0.0.6/32'];
