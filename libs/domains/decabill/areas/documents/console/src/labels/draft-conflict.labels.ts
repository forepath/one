import type { FpcConflictRow } from '@forepath/shared/frontend/ui-components';
import type { EntryDifference } from '@forepath/shared/frontend/util-versions';

import { documentLanguageLabel } from './document-editor.labels';

const FIELDS: Readonly<Record<string, string>> = {
  name: $localize`:@@documents-authoring-name:Name`,
  description: $localize`:@@documents-authoring-description:Description`,
  category: $localize`:@@documents-blocks-category:Category`,
  locked: $localize`:@@documents-blocks-locked:Locked in documents`,
  title: $localize`:@@documents-editor-documentTitle:Document title`,
  language: $localize`:@@documents-conflict-language:Language`,
  definition: $localize`:@@documents-conflict-content:Content`,
  content: $localize`:@@documents-conflict-content:Content`,
  parties: $localize`:@@documents-editor-parties:Parties`,
  message: $localize`:@@documents-admin-message:Message to the signers`,
  expiresOn: $localize`:@@documents-admin-expiresOn:Expires on`,
  reminderFirstDays: $localize`:@@documents-admin-reminderFirst:First reminder after (days)`,
  reminderIntervalDays: $localize`:@@documents-admin-reminderInterval:Then every (days)`,
  allowPaper: $localize`:@@documents-admin-allowPaper:Signers may sign on paper`,
  sharedWithCustomer: $localize`:@@documents-admin-shared:Visible to the customer`,
};

function partyText(party: unknown): string {
  const { name, email, userId } = party as { name?: string; email?: string; userId?: string };

  return name || email || userId || '-';
}

function toText(field: string, value: unknown, isMine: boolean): string {
  if (field === 'definition' || field === 'content') {
    return isMine
      ? $localize`:@@documents-conflict-myContent:Your text`
      : $localize`:@@documents-conflict-savedContent:The saved text`;
  }

  if (typeof value === 'boolean') {
    return value ? $localize`:@@documents-conflict-yes:Yes` : $localize`:@@documents-conflict-no:No`;
  }

  if (Array.isArray(value)) return value.map(partyText).join(', ') || '-';

  if (field === 'language') return documentLanguageLabel(String(value));

  return value === null || value === undefined || value === '' ? '-' : String(value);
}

/** One line of the dialog about changes of somebody else. */
export function draftConflictRow({ field, mine, current, isMine }: EntryDifference<object>): FpcConflictRow {
  return {
    field,
    label: FIELDS[field] ?? field,
    mine: toText(field, mine, true),
    current: toText(field, current, false),
    isMine,
  };
}
