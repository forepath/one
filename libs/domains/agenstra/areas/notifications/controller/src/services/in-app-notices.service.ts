import { type AgenstraNoticeRules, NOTICE_RULES } from '@agenstra/notifications-api';
import type { InAppNotice, InAppNotices, PublishedEvent } from '@forepath/notification-delivery-api';
import { Inject, Injectable } from '@nestjs/common';

import { MAX_WORKSPACE_NAMES, WORKSPACE_NAME_TTL_MS } from '../constants/notice-limits.constants';
import { NoticeRecipientsRepository } from '../repositories/notice-recipients.repository';
import { toInAppNotice } from '../utils/notices.utils';
import { toProviderNotice } from '../utils/provider-notices.utils';

/** After these events a user may be in other rooms. With the field that has the id of the user. */
const MEMBERSHIP_EVENTS: Partial<Record<string, string>> = {
  'client_user.created': 'userId',
  'client_user.deleted': 'userId',
  'user.updated': 'id',
  'user.deleted': 'id',
};

/** Which events become notices of the console, by the rules of their areas. */
@Injectable()
export class InAppNoticesService implements InAppNotices {
  private readonly workspaceNames = new Map<string, { name: string | null; at: number }>();

  constructor(
    @Inject(NOTICE_RULES) private readonly rules: AgenstraNoticeRules,
    private readonly recipients: NoticeRecipientsRepository,
  ) {}

  async find(event: PublishedEvent): Promise<InAppNotice | null> {
    const userId = event.data?.[MEMBERSHIP_EVENTS[event.type] ?? ''];

    if (typeof userId === 'string') return { refreshUserId: userId };

    const rule = this.rules[event.type];
    const notice =
      event.type === 'provider.notice' ? toProviderNotice(event) : rule ? toInAppNotice(rule, event) : null;

    if (!notice?.message) return notice;

    const { draft } = notice.message;
    const params = { ...draft.params, ...(await this.listNameParams(draft.params ?? {})) };

    return { ...notice, message: { ...notice.message, draft: { ...draft, params } } };
  }

  /** Name of the workspace, when the event only has its id. */
  private async listNameParams({ clientId, clientName }: Record<string, unknown>): Promise<Record<string, unknown>> {
    const name =
      typeof clientId === 'string' && typeof clientName !== 'string' && (await this.findWorkspaceName(clientId));

    return name ? { clientName: name } : {};
  }

  private async findWorkspaceName(clientId: string): Promise<string | null> {
    const cached = this.workspaceNames.get(clientId);

    if (cached && Date.now() - cached.at < WORKSPACE_NAME_TTL_MS) return cached.name;

    // The name is optional
    const name = await this.recipients.findWorkspaceName(clientId).catch(() => null);

    if (this.workspaceNames.size >= MAX_WORKSPACE_NAMES)
      this.workspaceNames.delete(this.workspaceNames.keys().next().value as string);

    this.workspaceNames.set(clientId, { name, at: Date.now() });

    return name;
  }
}
