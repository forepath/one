export const CustomerType = {
  BUSINESS: 'business',
  CONSUMER: 'consumer',
} as const;

export type CustomerType = (typeof CustomerType)[keyof typeof CustomerType];
