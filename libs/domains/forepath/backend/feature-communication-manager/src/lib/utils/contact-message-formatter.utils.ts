export interface ContactMessageInput {
  name: string;
  email: string;
  message: string;
  phone?: string;
  company?: string;
  /**
   * The request was attached to an existing Chatwoot contact (matching email / phone). The public form is not
   * authenticated, so staff must not assume the sender is that contact.
   */
  attachedToExistingContact?: boolean;
}

export const UNVERIFIED_SUBMISSION_NOTE =
  '[Unverified submission] Sent through the public contact form without authentication and attached to an ' +
  'existing contact by matching contact data. Verify the identity before sharing account details.';

export function formatContactRequestMessage(input: ContactMessageInput): string {
  const lines = [
    ...(input.attachedToExistingContact ? [UNVERIFIED_SUBMISSION_NOTE, ''] : []),
    'Contact request from website',
    '',
    `Name: ${input.name.trim()}`,
    `Email: ${input.email.trim()}`,
  ];

  if (input.phone?.trim()) {
    lines.push(`Phone: ${input.phone.trim()}`);
  }

  if (input.company?.trim()) {
    lines.push(`Company: ${input.company.trim()}`);
  }

  lines.push('', 'Message:', input.message.trim());

  return lines.join('\n');
}
