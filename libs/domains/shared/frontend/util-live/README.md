# shared-frontend-util-live

Pages load again by themselves when something has changed on the server. The live connection only carries notices (area, id, what happened), the contents come from the API as usual. The server part is in `libs/domains/shared/backend/util-live`.

```ts
export class InvoicesPage {
  constructor() {
    liveReload('invoices', () => this.invoices.reload());
  }
}
```

- `liveReload` starts with the page and ends with it. With a signal, a page watches the entry that it shows right now.
- There is one connection per tab. A hidden tab waits and loads once when it is visible again. After an interruption every open page loads once.
- Without a live connection, open pages load every 60 seconds. `LiveConnection.state` says whether the page is live.
- A reload must be quiet: no loading indicator, no jump, and never over something that somebody is typing.
- Each console provides `LIVE_ENVIRONMENT`.
