export type PublicWithdrawalStep = 'details' | 'code' | 'acknowledge' | 'done';
export type PublicWithdrawalResumeStep = 'code' | 'acknowledge';

export interface PublicWithdrawalAddressee {
  name: string;
  lines: string[];
  vatId?: string;
  email?: string;
}

/** What is withdrawn: a subscription (plan order) or an article order of the shop. */
export type PublicWithdrawalTargetType = 'subscription' | 'article_order';

export interface RequestPublicWithdrawalDto {
  /** Default `subscription` on the server. */
  targetType?: PublicWithdrawalTargetType;
  /** SUB-123456; required for subscriptions. */
  subscriptionNumber?: string;
  /** ORD-2026-00001; required for article orders. */
  orderNumber?: string;
  customerName: string;
  email: string;
  company?: string;
  orderedOn: string;
  receivedOn?: string;
}

export interface PublicWithdrawalRequestResponse {
  requestId: string;
  resumed: boolean;
  resumeStep: PublicWithdrawalResumeStep;
  message: string;
}

export interface VerifyPublicWithdrawalCodeDto {
  requestId: string;
  code: string;
}

export interface PublicWithdrawalVerifyCodeResponse {
  resumeStep: PublicWithdrawalResumeStep;
  /** One-time secret the confirm step needs (kept in memory only). */
  confirmationToken: string;
  message: string;
}

export interface ConfirmPublicWithdrawalDto {
  requestId: string;
  acknowledgeWithdrawal: true;
  confirmationToken: string;
}

export interface PublicWithdrawalConfirmResponse {
  message: string;
}
