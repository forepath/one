/** The sender in the header and footer of emails, as on an invoice. */
export interface EmailCompanyFrom {
  name: string;
  lines: string[];
  vatId?: string;
  email?: string;
}
