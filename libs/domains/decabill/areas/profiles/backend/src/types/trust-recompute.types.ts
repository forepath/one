/** Whose score has to be calculated again. An account can have a customer and an employee. */
export type TrustRecomputeTarget = { kind: 'supplier'; profileId: string } | { kind: 'account'; userId: string };

export type EventData = Readonly<Record<string, unknown>>;

export type FindTarget = (data: EventData) => TrustRecomputeTarget | null;
