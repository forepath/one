/** SQL expression for the full name of a profile, or NULL. */
export const personName = (alias: string): string =>
  `NULLIF(TRIM(CONCAT_WS(' ', ${alias}.first_name, ${alias}.last_name)), '')`;

/** SQL expression for the company of a profile, or its full name. */
export const companyOrPerson = (alias: string): string =>
  `COALESCE(NULLIF(TRIM(${alias}.company), ''), ${personName(alias)})`;
