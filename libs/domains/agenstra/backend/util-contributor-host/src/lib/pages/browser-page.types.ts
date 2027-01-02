/** A route of a contributor that people open in the browser, for example after they signed in somewhere else. */
export interface BrowserPage {
  /** Path of the route without a slash at the start: `acme/:id/callback`. It has the key of the contributor in it. */
  path: string;
}
