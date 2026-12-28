<!-- nav: Häufige Probleme -->

# Häufige Probleme

Häufige Probleme in Decabill und ihre Lösungen.

## Verbindungsprobleme

### Billing Console erreicht die API nicht

**Symptome**: Netzwerkfehler in der Browser-Konsole; fehlgeschlagene `fetch`-Aufrufe an die Billing API

**Lösungen**:

- Prüfen Sie, ob der Billing Manager läuft: `nx serve decabill-backend-billing-manager` oder `docker compose ps`
- Prüfen Sie die API-URL in der Konfiguration der Console: `http://localhost:3200`
- Setzen Sie unter Docker `CSP_CONNECT_SRC_EXTRA` auf den Origin der API (Compose-Standard: `http://host.docker.internal:3200`)
- Prüfen Sie, ob `CORS_ORIGIN` der API den Origin der Console enthält (oder in der Entwicklung `*`)

### WebSocket-Verbindung schlägt fehl

**Symptome**: Der Dashboard-Status aktualisiert sich nicht; WebSocket-Fehler in der Browser-Konsole

**Lösungen**:

- Prüfen Sie die WebSocket-URL: `http://localhost:3200/socket/billing`
- Prüfen Sie, ob `WEBSOCKET_CORS_ORIGIN` (oder ersatzweise `CORS_ORIGIN`) den Origin der Console enthält
- Stellen Sie sicher, dass Sie eine interaktive Authentifizierung nutzen (oidc / saml / users); Clients mit API-Schlüssel erhalten keine Dashboard-Streams
- Achten Sie in mandantenfähigen Umgebungen darauf, dass beim Handshake **`X-Tenant`** mitgesendet wird

## Authentifizierungsprobleme

### Fehler „Unauthorized“ (401)

**Symptome**: API-Requests liefern 401 Unauthorized

**Lösungen**:

- Prüfen Sie, ob der Header `Authorization` (Sitzungs-JWT oder OIDC-Access-Token) gültig ist
- Prüfen Sie, ob `STATIC_API_KEY` mit der Serverkonfiguration übereinstimmt
- Prüfen Sie `AUTHENTICATION_METHOD` und die implizite Auflösung (siehe **[DR-004](../security/accepted-risks.md#dr-004-auflösung-der-authentifizierungsmethode-im-backend)**)

### Fehler „Forbidden“ oder Mandantenfehler (400/403)

**Symptome**: Requests schlagen mit mandantenbezogenen Fehlern fehl

**Lösungen**:

- Senden Sie den Header **`X-Tenant`** mit einer ID aus **`TENANTS`**. Bei **`TENANTS_ALLOW_DEFAULT=false`** ist `default` nicht zulässig; fehlende, leere oder `default`-Werte in **`X-Tenant`** führen zu 400
- Stellen Sie bei Benutzerauthentifizierung sicher, dass die `tenant_id` des Benutzers mit **`X-Tenant`** übereinstimmt. Setzen Sie bei Authentifizierung per API-Schlüssel **`STATIC_API_KEY_TENANT_ID`**, wenn der Schlüssel an einen Mandanten gebunden ist (siehe **[DR-002](../security/accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt)**)

### OIDC- / SAML-Authentifizierung schlägt fehl

**Symptome**: Weiterleitungsschleifen bei der Anmeldung, `401 Invalid or expired token` oder SAML-Callback mit `error=saml_failed`

**Lösungen**:

- OIDC: `OIDC_ISSUER` muss exakt dem `iss` des Tokens entsprechen (auch der `issuer` im Discovery-Dokument muss übereinstimmen); verwenden Sie `OIDC_DISCOVERY_URL`, wenn die API den IdP unter einem anderen Hostnamen erreicht
- OIDC: Mit `OIDC_TOKEN_VALIDATION=ONLINE` (Standard) muss der IdP einen Introspection-Endpoint bereitstellen und `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` akzeptieren; andernfalls verwenden Sie `OFFLINE`
- OIDC: Prüfen Sie, ob `OIDC_AUDIENCE` / `OIDC_AUTHORIZED_PARTIES` zu `aud` / `azp` des Tokens passen und ob die Redirect-URIs des Console-Clients die URL der Console enthalten
- SAML: Prüfen Sie `SAML_IDP_CERT` und `SAML_IDP_ISSUER` sowie, ob der IdP Assertions oder Responses signiert, eine persistente (nicht transiente) NameID verwendet und an `SAML_SP_ACS_URL` sendet; die Backend-Logs enthalten den Ablehnungsgrund
- `AUTHENTICATION_METHOD=keycloak` führt zu einem Fehler beim Start: Stellen Sie auf `oidc` um (siehe Dokumentation zur Authentifizierung, „Migration von keycloak“)

## Probleme mit Stripe und Zahlungen

### Checkout-Sitzung schlägt fehl

**Symptome**: Der Stripe-Checkout startet nicht oder liefert Fehler

**Lösungen**:

- Prüfen Sie, ob `STRIPE_SECRET_KEY` gesetzt ist und zum Modus im Stripe-Dashboard passt (Test oder Live)
- Prüfen Sie, ob `STRIPE_CHECKOUT_SUCCESS_URL` und `STRIPE_CHECKOUT_CANCEL_URL` auf gültige URLs der Console verweisen
- Prüfen Sie die Logs der Billing API auf Fehler der Stripe-API

### Webhook-Events werden nicht verarbeitet

**Symptome**: Zahlungen sind in Stripe erfolgreich, der Rechnungsstatus ändert sich aber nicht

**Lösungen**:

- Stellen Sie sicher, dass die URL des Webhook-Endpunkts von Stripe aus erreichbar ist
- Prüfen Sie, ob `STRIPE_WEBHOOK_SECRET` mit dem Signing Secret des Endpunkts im Stripe-Dashboard übereinstimmt
- Prüfen Sie, ob der Worker-Container läuft (`QUEUE_ROLE=worker`)
- Untersuchen Sie fehlgeschlagene Jobs in Bull Board unter `/admin/queues`

## Hintergrund-Jobs und Valkey

### Jobs laufen nicht

**Symptome**: Abonnements werden nicht abgerechnet; Erinnerungen werden nicht versendet; überfällige Rechnungen werden nicht aktualisiert

**Lösungen**:

- Stellen Sie sicher, dass Valkey läuft (Compose: Port **6380** auf dem Host)
- Prüfen Sie `VALKEY_HOST`, `VALKEY_PORT` und `VALKEY_KEY_PREFIX=decabill-billing`
- Stellen Sie sicher, dass der Scheduler-Container mit `QUEUE_ROLE=scheduler` läuft
- Stellen Sie sicher, dass der Worker-Container mit `QUEUE_ROLE=worker` läuft
- Die API muss zuerst fehlerfrei laufen (Migrationen angewendet)

### Bull Board ist nicht erreichbar

**Symptome**: 401 auf `/admin/queues` oder Verbindung abgelehnt

**Lösungen**:

- Verwenden Sie die URL `http://localhost:3200/admin/queues` (nicht `/api/admin/queues`)
- Setzen Sie `QUEUE_BULL_BOARD_ENABLED=true` im API-Container
- Geben Sie `QUEUE_BULL_BOARD_USERNAME` und `QUEUE_BULL_BOARD_PASSWORD` an
- Im Produktivbetrieb ist ein Passwort erforderlich, wenn Bull Board aktiviert ist

### Valkey-Verbindungsfehler in den Worker-Logs

**Symptome**: Worker oder Scheduler können keine Verbindung zu Valkey herstellen

**Lösungen**:

- Bei Entwicklung auf dem Host: `VALKEY_PORT=6380`, wenn Sie das Valkey-Port-Mapping aus Compose verwenden
- Innerhalb des Compose-Netzwerks: `VALKEY_HOST=valkey`, `VALKEY_PORT=6379`
- Prüfen Sie den Zustand von Valkey: `docker compose exec valkey valkey-cli ping`

## Datenbankprobleme

### Datenbankverbindung schlägt fehl

**Symptome**: Die API startet nicht; Fehler bei Migrationen

**Lösungen**:

- Prüfen Sie, ob PostgreSQL läuft
- Prüfen Sie `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`
- Stellen Sie sicher, dass nur die Rolle API bzw. `all` beim Start Migrationen ausführt

### Fehler bei Migrationen

**Symptome**: Schemafehler nach einem Upgrade

**Lösungen**:

- Starten Sie zuerst nur den API-Container und warten Sie, bis er fehlerfrei läuft, bevor Sie die Worker starten
- Prüfen Sie die Migrations-Logs des Containers mit `QUEUE_ROLE=api`
- Stellen Sie im Produktivbetrieb ein Backup wieder her, falls eine Migration nur teilweise durchgelaufen ist

### Fehler mit dem Verschlüsselungsschlüssel

**Symptome**: Fehler beim Lesen verschlüsselter Felder von Abonnementpositionen

**Lösungen**:

- Setzen Sie `ENCRYPTION_KEY` einheitlich für API, Worker und Scheduler
- Ändern Sie `ENCRYPTION_KEY` nicht ohne einen Plan zur Datenmigration der verschlüsselten Spalten

## CORS- und CSP-Probleme

### CORS-Fehler im Browser

**Symptome**: CORS-Fehler in der Browser-Konsole bei API-Aufrufen

**Lösungen**:

- Setzen Sie `CORS_ORIGIN` auf den Origin der Billing Console (bei mehreren kommagetrennt)
- Ist `CORS_ORIGIN` im Produktivbetrieb nicht gesetzt, ist CORS vollständig deaktiviert

### CSP blockiert API-Aufrufe

**Symptome**: CSP-Verstöße in der Konsole; blockiertes `connect-src`

**Lösungen**:

- Tragen Sie die API-URL in die Laufzeitkonfiguration `CONFIG` ein (deren Origins werden automatisch zugelassen) oder ergänzen Sie den Origin der API in `CSP_CONNECT_SRC_EXTRA`
- `connect-src` enthält kein pauschales `https:` / `wss:`: Jeder Origin von API, WebSocket und Identity-Provider, den der Browser aufruft, muss aus `CONFIG` oder `CSP_CONNECT_SRC_EXTRA` stammen
- Fehler bei Inline-Skripten (`script-src`): Nur Skripte des ausgelieferten HTML mit Nonce werden ausgeführt; Hosts für Tags von Drittanbietern gehören in `CSP_SCRIPT_SRC_EXTRA`
- Testen Sie vorübergehend mit `CSP_ENFORCE=false`, um zu bestätigen, dass CSP die Ursache ist

## Probleme bei der Bereitstellung

### Server-Bereitstellung schlägt fehl

**Symptome**: Abonnementpositionen bleiben im Status Bereitstellung oder Nachbestellung hängen

**Lösungen**:

- Prüfen Sie, ob die Zugangsdaten des Providers gültig sind (Kunden-Cloud-Konto, Servicetyp oder **Administration → Einstellungen → Anbieter**)
- Ein Provider oder Tarif fehlt im Bestellformular: Es gibt keinen vollständigen Satz Zugangsdaten (AWS, Azure und dataforest benötigen mehrere Werte), siehe [Nutzbare Provider](../features/customer-provider-selection.md#nutzbare-provider)
- AWS `AddressLimitExceeded`: Das Konto hat in der Region keine Elastic-IP-Adresse mehr frei (Standardkontingent 5), erhöhen Sie **EC2-VPC Elastic IPs**
- AWS `OptInRequired`: Aktivieren Sie die Region im AWS-Konto
- Azure: Registrieren Sie die Ressourcenanbieter `Microsoft.Compute` und `Microsoft.Network` im Abonnement und prüfen Sie das vCPU-Kontingent der Region
- „Server type is currently not available“: Der Provider nennt für diese Kombination aus Provider, Region und Servertyp keinen Preis
- Prüfen Sie die Worker-Logs auf Fehler der Cloud-API
- Untersuchen Sie die Jobs `backorder-retry` in Bull Board
- Lesen Sie **[DR-001](../security/accepted-risks.md#dr-001-bereitstellungs-ssh-skript-vorlagen)** zur SSH-Konfiguration neuer Instanzen

## Probleme mit Rate Limits

### 429 Too Many Requests

**Symptome**: Die API liefert 429

**Lösungen**:

- Erhöhen Sie `RATE_LIMIT_LIMIT` oder `RATE_LIMIT_TTL`
- Deaktivieren Sie das Rate Limiting in der Entwicklung: `RATE_LIMIT_ENABLED=false`

## Weiterführende Dokumentation

- **[Debugging-Leitfaden](./debugging-guide.md)**: Strategien für das Debugging
- **[Hintergrund-Jobs](../deployment/background-jobs.md)**: Queue-Architektur
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**: Referenz der Variablen

---

_Ausführlichere Hinweise zum Debugging finden Sie im [Debugging-Leitfaden](./debugging-guide.md)._
