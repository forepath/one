export const ORDERS_SCOPES = [
  // Article orders (shop goods); write: order / cancel own orders; admin: all orders, confirm / decline
  'orders:read',
  'orders:write',
  'orders:admin',
  // Own shopping cart (articles and configured plans); write: change it and check out (checkout also needs
  // orders:write for articles / subscriptions:write for plans)
  'cart:read',
  'cart:write',
] as const;
