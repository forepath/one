import {
  InAppNoticesService,
  InAppRecipientsService,
  NoticeRecipientsRepository,
} from '@agenstra/notifications-controller';
import { AGENSTRA_NOTICE_RULES } from '@forepath/agenstra/backend/feature-agent-controller';
import type { InAppNotices } from '@forepath/notification-delivery-api';
import type { FindOperator } from 'typeorm';

/** The rules of the application, with a directory that knows one workspace. */
export const createNotices = (): InAppNotices =>
  new InAppNoticesService(
    AGENSTRA_NOTICE_RULES,
    new NoticeRecipientsRepository(
      {} as never,
      {} as never,
      {
        findOne: async ({ where: { id } }: { where: { id: string } }) =>
          id === 'workspace-1' ? { id, name: 'Workspace One' } : null,
      } as never,
    ),
  );

type Row = Record<string, string | null>;
type Where = Record<string, FindOperator<unknown>>;

/** Rooms only accept ids in this format. */
const ID_PREFIX = '00000000-0000-4000-8000-';
const NAMES = [
  'user-1',
  'creator',
  'member',
  'locked-member',
  'administrator',
  'manager',
  'locked-manager',
  'stranger',
];
const idOf = (name: string): string => `${ID_PREFIX}${String(NAMES.indexOf(name) + 1).padStart(12, '0')}`;
const nameOf = (id: string): string => NAMES[Number(id.slice(ID_PREFIX.length)) - 1];
const WORKSPACE = `${ID_PREFIX}000000000099`;
const matches = (row: Row, where: Where): boolean =>
  Object.entries(where).every(([field, { type, value }]) =>
    type === 'isNull' ? row[field] === null : (value as unknown[]).includes(row[field]),
  );
const table = (rows: Row[]): never =>
  ({
    find: async ({ where }: { where: Where | Where[] }) =>
      rows.filter((row) => [where].flat().some((condition) => matches(row, condition))),
  }) as never;

/** Names of the accounts that get a notice for these rooms. */
export async function findRecipients(rooms: readonly string[]): Promise<string[]> {
  const repository = new NoticeRecipientsRepository(
    table(
      NAMES.map((name) => ({
        id: idOf(name),
        role: name
          .replace('locked-', '')
          .replace('administrator', 'admin')
          .replace(/^(?!admin|manager).*$/, 'user'),
        lockedAt: name.startsWith('locked') ? '2026-08-01' : null,
      })),
    ),
    table(['member', 'locked-member'].map((name) => ({ clientId: WORKSPACE, userId: idOf(name) }))),
    table([{ id: WORKSPACE, userId: idOf('creator') }]),
  );
  const ids = await new InAppRecipientsService(repository).resolveUserIds(
    'instance',
    rooms.map((room) => room.replace('client:workspace-1', `client:${WORKSPACE}`).replace('user-1', idOf('user-1'))),
  );

  return ids.map(nameOf);
}
