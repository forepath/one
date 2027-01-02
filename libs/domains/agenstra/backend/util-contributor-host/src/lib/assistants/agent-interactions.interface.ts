export type AgentPermissionReply = 'once' | 'always' | 'reject';

/** Answers to what an assistant asks. Each method returns the ids of everything that is answered with it. */
export interface AgentInteractions {
  replyPermission(
    agentId: string,
    containerId: string,
    permissionId: string,
    reply: AgentPermissionReply,
    sessionId?: string,
  ): Promise<string[]>;

  replyQuestion(
    agentId: string,
    containerId: string,
    questionId: string,
    answers: string[] | undefined,
    reject: boolean,
    sessionId?: string,
  ): Promise<string[]>;
}
