<!-- nav: Debugging-Leitfaden -->

# Debugging-Leitfaden

Strategien und Werkzeuge, mit denen Sie Probleme in Decabill untersuchen.

## Logging

### Anwendungs-Logs

```bash
# Billing manager API (local)
nx serve decabill-backend-billing-manager

# Docker Compose
cd apps/decabill/backend-billing-manager
docker compose logs -f backend-billing-manager
docker compose logs -f backend-billing-manager-worker
docker compose logs -f backend-billing-manager-scheduler
```

### Log-Level

Wo unterstützt, konfigurieren Sie die Log-Level über Umgebungsvariablen:

- `LOG_LEVEL=debug` – Ausführliche Debugging-Informationen
- `LOG_LEVEL=info` – Allgemeine Informationen
- `LOG_LEVEL=warn` – Warnungen
- `LOG_LEVEL=error` – Nur Fehler

### Korrelations-IDs

Übergeben Sie bei API-Requests `X-Correlation-Id` oder `X-Request-Id`, um einen einzelnen Vorgang über die Logs von API und Worker hinweg nachzuverfolgen. Innerhalb des Request-Kontexts enthalten die Zugriffsprotokolle in der Nest-Ausgabe `[corr=…]`.

### Log-Muster

Häufige Muster, nach denen Sie suchen können:

- **Verbindungsfehler**: Datenbank, Valkey, SMTP, Stripe, Cloud-APIs
- **Authentifizierungsfehler**: Ungültiger API-Schlüssel, abgelaufenes JWT, falscher Mandant
- **Queue-Fehler**: Verbindungsfehler von BullMQ, Exceptions im Job-Prozessor
- **Zahlungsfehler**: Fehlgeschlagene Stripe-Signaturprüfungen, Fehler bei Checkout-Sitzungen

Secrets werden in den Zugriffsprotokollen geschwärzt; verlassen Sie sich nicht darauf, vollständige Token-Werte in den Logs zu finden.

## Bull Board und Queue-Debugging

Wenn in der API `QUEUE_BULL_BOARD_ENABLED=true` gesetzt ist:

- URL: `http://localhost:3200/admin/queues`
- Zugangsdaten: `QUEUE_BULL_BOARD_USERNAME` / `QUEUE_BULL_BOARD_PASSWORD`

Mit Bull Board können Sie:

- fehlgeschlagene Jobs und Stacktraces untersuchen
- hängengebliebene Jobs für Abonnementabrechnung oder Bereitstellung erneut ausführen
- prüfen, ob die wiederkehrenden Koordinator-Jobs registriert sind

Die Job-Namen sind in `apps/decabill/backend-billing-manager/src/queue/job-registry.ts` definiert.

## Debugging-Werkzeuge

### Browser-DevTools

- **Tab „Network“**: API-Aufrufe, WebSocket-Upgrade und Stripe-Weiterleitungen beobachten
- **Tab „Console“**: CSP-Verstöße, Angular-Fehler
- **Tab „Application“**: Session Storage für OIDC-Sitzungen, Local Storage für Sitzungstoken von users / SAML

### Docker-Debugging

```bash
docker exec -it billing-manager-api /bin/sh
docker exec -it billing-manager-worker /bin/sh
docker stats billing-manager-api
```

### Valkey-Debugging

```bash
# From host (compose default port)
valkey-cli -p 6380 ping   # redis-cli works as well

# Inside compose network
docker compose exec valkey valkey-cli ping
docker compose exec valkey valkey-cli keys 'decabill-billing*'
```

### Datenbank-Debugging

```bash
psql -h localhost -U postgres -d postgres

# Example tenant-scoped queries
SELECT id, tenant_id, status FROM subscriptions LIMIT 10;
SELECT id, tenant_id, status FROM invoices ORDER BY created_at DESC LIMIT 10;
```

## API-Tests

### Health Check

```bash
curl http://localhost:3200/api/health
```

### Authentifizierter Request

```bash
curl -H "Authorization: ApiKey your-api-key" \
  -H "X-Tenant: default" \
  http://localhost:3200/api/billing/subscriptions
```

Passen Sie den Pfad an Ihre OpenAPI-Spezifikation an.

### Stripe-Webhook (lokale Tests)

Leiten Sie Webhooks mit der Stripe CLI an Ihre lokale API weiter:

```bash
stripe listen --forward-to localhost:3200/api/billing/stripe/webhook
```

Setzen Sie `STRIPE_WEBHOOK_SECRET` auf das Signing Secret, das `stripe listen` ausgibt.

## WebSocket-Tests

Socket.IO für die Abrechnung teilt sich den HTTP-Port **3200** und nutzt den Namespace **`socket/billing`**.

Verwenden Sie den Network-Tab der Browser-DevTools oder einen Socket.IO-Client mit:

- korrektem Origin (CORS)
- Auth-Token oder Sitzung, wie es Ihr Authentifizierungsmodus verlangt
- Header **`X-Tenant`** beim Handshake in mandantenfähigen Umgebungen

## Häufige Debugging-Szenarien

### Abonnement wird nicht abgerechnet

1. Prüfen Sie in Bull Board, ob `subscription-billing.coordinator` wiederkehrend läuft
2. Prüfen Sie, ob der Worker Jobs vom Typ `subscription-billing.unit` verarbeitet
3. Prüfen Sie Abonnementstatus und Abrechnungsdaten in der Datenbank
4. Prüfen Sie `BILLING_SCHEDULER_INTERVAL` und die Umgebungsvariablen für die Batch-Größe

### Rechnungs-PDF fehlt

1. Prüfen Sie, ob Worker und API im Compose-Setup `billing_file_data` gemeinsam nutzen (`FILE_STORAGE_ROOT`, Standard `/data`)
2. Prüfen Sie `FILE_STORAGE_ROOT` und ob die Rechnungsdateien unter `{root}/customer/invoices` liegen (während des parallelen Lesens kann noch das ältere `{root}/invoices` existieren)
3. Prüfen Sie die Worker-Logs während der Jobs zur PDF-Erzeugung

### Mandantendaten im falschen Mandanten

1. Stellen Sie sicher, dass die Console den korrekten **`X-Tenant`** sendet
2. Lesen Sie bei Authentifizierung per API-Schlüssel **[DR-002](../security/accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt)**
3. Prüfen Sie, ob die `tenant_id` des Benutzers in der Datenbank dem erwarteten Mandanten entspricht

## Performance-Debugging

### API-Performance

- Überwachen Sie die Antwortzeiten aufwendiger Admin-Listen-Endpoints
- Prüfen Sie die Ausführungspläne der Datenbankabfragen bei großen Mandantendatenbeständen
- Prüfen Sie die Rate-Limiting-Metriken, wenn 429-Antworten auftreten

### Worker-Performance

- Stimmen Sie `QUEUE_WORKER_CONCURRENCY_<QUEUE>` auf CPU und die Limits externer APIs ab
- Skalieren Sie horizontal mit zusätzlichen Worker-Containern
- Beobachten Sie den Arbeitsspeicher von Valkey, während sich der Job-Verlauf ansammelt (Jobs werden nicht automatisch entfernt)

### Datenbank-Performance

- Indexnutzung bei Abfragen mit Filter auf `tenant_id`
- Größe des Verbindungspools unter Batch-Last des Schedulers

## Weiterführende Dokumentation

- **[Häufige Probleme](./common-issues.md)**: Häufige Probleme und Lösungen
- **[Hintergrund-Jobs](../deployment/background-jobs.md)**: Queue-Rollen und Job-Registry
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**: Scheduler-Intervalle

---

_Zu konkreten Problemen siehe [Häufige Probleme](./common-issues.md)._
