import { type InAppNotificationRecipientResolver, INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { Injectable } from '@nestjs/common';

import { MAX_NOTICE_RECIPIENTS } from '../constants/notice-limits.constants';
import { NoticeRecipientsRepository } from '../repositories/notice-recipients.repository';
import { parseNoticeRooms } from '../utils/notice-rooms.utils';

/**
 * Accounts behind the rooms of a notice, when it is stored: a user, the members and the creator of a workspace, or
 * the staff. Locked accounts get nothing.
 */
@Injectable()
export class InAppRecipientsService implements InAppNotificationRecipientResolver {
  constructor(private readonly recipients: NoticeRecipientsRepository) {}

  async resolveUserIds(scopeKey: string, rooms: readonly string[]): Promise<string[]> {
    if (scopeKey !== INSTANCE_SCOPE_KEY) return [];

    const { userIds, workspaceIds, staff } = parseNoticeRooms(rooms);
    const memberIds = workspaceIds.length > 0 ? await this.recipients.listMemberIds(workspaceIds) : [];
    const candidates = [...new Set([...userIds, ...memberIds])].slice(0, MAX_NOTICE_RECIPIENTS);

    if (candidates.length === 0 && !staff) return [];

    const accountIds = await this.recipients.listActiveAccountIds(candidates, { staff });

    return [...new Set(accountIds)].slice(0, MAX_NOTICE_RECIPIENTS);
  }
}
