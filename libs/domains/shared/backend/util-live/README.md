# shared-backend-util-live

Everything a console shows follows a change within about two seconds. The server sends no contents, only a notice: area, id and what happened. The console then loads the entry through the normal API, so the access rules stay in one place.

## Declare an area

```ts
export const INVOICE_LIVE = live('invoices', {
  access: InvoiceReadAccess,
  scope: 'invoices:read',
  entities: [liveEntity(InvoiceEntity), liveEntity(InvoiceLineEntity, { idColumn: 'invoiceId' })],
});

@Module({ imports: [LiveModule.forArea([INVOICE_LIVE], [InvoiceDataModule])] })
```

- `access` is the read rule: who may read the whole area, and which users may read certain entries.
- `entities` are the tables of the area. Every change of them sends the notice after the transaction, in routes, jobs and webhooks alike. `quietColumns` are columns whose change is not worth a notice.
- A change by query without an entity only says that something in the area has changed, and only tells people who may read all of it. Where customers should see it, call `LiveService.changed(INVOICE_LIVE, { id, action: 'updated' })` after saving.
- Pass `userIds` with a deleted entry of a customer. Afterwards nobody can look up who it belonged to. Changes of tables do not know it, so customers see the deletion with the next load.

## Rules

- An area without a read rule cannot be watched. Whoever may not read an entry does not learn that it exists.
- Each product adds one gateway that extends `LiveGatewayBase`. A connection belongs to one person and one tenant and is checked every 30 seconds. `LiveService.recheck` checks at once.
- Messages reach all API processes through the key-value store. Without one they stay inside the process.
- `PubSubBus` and `SocketSessions` are also the base of the older live connections.
