export const TicketPriority = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
} as const;
export type TicketPriority = (typeof TicketPriority)[keyof typeof TicketPriority];

export const TicketStatus = {
  DRAFT: 'draft',
  TODO: 'todo',
  IN_PROGRESS: 'in_progress',
  PROTOTYPE: 'prototype',
  DONE: 'done',
  CLOSED: 'closed',
} as const;
export type TicketStatus = (typeof TicketStatus)[keyof typeof TicketStatus];

export const KnowledgeRelationSourceType = {
  TICKET: 'ticket',
  PAGE: 'page',
} as const;
export type KnowledgeRelationSourceType =
  (typeof KnowledgeRelationSourceType)[keyof typeof KnowledgeRelationSourceType];

export const KnowledgeRelationTargetType = {
  TICKET: 'ticket',
  FOLDER: 'folder',
  PAGE: 'page',
} as const;
export type KnowledgeRelationTargetType =
  (typeof KnowledgeRelationTargetType)[keyof typeof KnowledgeRelationTargetType];
