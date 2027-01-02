/**
 * Tables of Decabill that contributors may refer to, in relations of their own entities and in quick search sources:
 * `@ManyToOne(HOST_TABLES.subscriptions, { onDelete: 'CASCADE' })`. They are read through the interfaces of the host.
 */
export const HOST_TABLES = {
  customerProfiles: 'billing_customer_profiles',
  subscriptions: 'billing_subscriptions',
  services: 'billing_subscription_items',
  articleOrders: 'billing_article_orders',
  dnsZones: 'billing_dns_zones',
  dnsZoneGrants: 'billing_dns_zone_grants',
} as const;
