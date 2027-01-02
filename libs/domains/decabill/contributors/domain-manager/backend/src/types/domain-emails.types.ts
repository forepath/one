/** Texts of an email about a domain in one language. `{domainName}` is the name of the domain. */
export interface DomainEmailTexts {
  subject: string;
  title: string;
  body: string;
  /** What the customer can do. */
  action: string;
}
