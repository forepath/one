import { browserPage } from '@forepath/agenstra/backend/util-contributor-host';
import { accept } from '@forepath/shared/backend/util-contributors';

/** The application reads the pages from the registrations before it starts to listen, so nothing is left to do here. */
export const acceptBrowserPages = accept(browserPage, () => undefined);
