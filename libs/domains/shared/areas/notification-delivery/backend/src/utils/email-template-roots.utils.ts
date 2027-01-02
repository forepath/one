import * as path from 'path';

const SOURCES = 'libs/domains/shared/areas/notification-delivery/backend/src/templates';

/** Folders with the templates of the sign-in emails, in the built application and in the sources. */
export function resolveIdentityEmailTemplateRoots(): string[] {
  return [
    path.join(__dirname, '..', 'templates'),
    path.join(__dirname, 'templates'),
    path.resolve(process.cwd(), 'templates'),
    path.resolve(process.cwd(), SOURCES),
  ];
}
