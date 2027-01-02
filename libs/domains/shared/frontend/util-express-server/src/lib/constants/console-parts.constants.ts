/** Where the server of the console serves the pages of packages. */
export const CONSOLE_PARTS_PATH = '/console-parts';

/** Element in the document with what the browser should load. Must match `util-contributor-loader`. */
export const CONSOLE_PARTS_ELEMENT_ID = 'console-parts';

/** How often the backend is asked for new packages while people open the console. */
export const CONSOLE_PARTS_REFRESH_MS = 60_000;
