<!-- nav: Umgebungskonfiguration -->

# Umgebungskonfiguration

Vollständige Referenz der Umgebungsvariablen, die Decabill verwendet.

## Einstellungen in der Console überschreiben

Die meisten der folgenden Einstellungen (alles außer Infrastruktur, Kryptografie, Authentifizierung, CORS / Rate Limits, Mandantenfähigkeit, Dateispeicher und dynamischen Plugins) können Sie in der Billing Console unter **Administration → Einstellungen** überschreiben. Eine Seitenleiste gruppiert sie nach Kategorien; jede Zeile zeigt, woher der aktuelle Wert stammt, und bietet **Speichern** und **Auf Standard zurücksetzen** an.

Auflösung, die spezifischste Ebene zuerst:

1. Überschreibung für einen **Mandanten**: gilt nur für diesen Mandanten. Verfügbar für Einstellungen, die je Request oder Job gelesen werden (Rechnungssteller, Belegbedingungen und Branding, Steuern, Widerruf, Mindestzahlbetrag, E-Mail / SMTP, Postversand, DNS-Provider und ihre Zugangsdaten, Mahnwesen und Inkasso, DATEV-Konten und -Nummern, Parameter des Buchhaltungsjournals).
2. Überschreibung für **Alle Mandanten**: gilt für jeden Mandanten ohne eigenen Wert.
3. Die **Umgebungsvariable** (wie unten dokumentiert), danach der integrierte Standardwert.

Beim Zurücksetzen wird die Überschreibung entfernt, sodass wieder die nächste Ebene gilt; die Umgebung selbst wird nie verändert. Einstellungen mit dem Hinweis **Neustart erforderlich** (Scheduler-Intervalle, Cron-Zeitpläne, Hauptschalter, Stripe-Schlüssel) werden beim Start gelesen und wirken erst nach einem Neustart der Backend-Prozesse. Andere Prozesse übernehmen Änderungen innerhalb von `SETTINGS_OVERRIDES_REFRESH_INTERVAL_MS` (Standard `30000`).

Zugriff: Abrechnungsadministratoren verwalten die Mandanteneinstellungen ihres eigenen Mandanten. Administratoren von Mandanten, die in `TENANTS_ALLOW_GLOBAL_VIEWS` aufgeführt sind, verwalten zusätzlich die Überschreibungen für alle Mandanten und die Einstellungen jedes konfigurierten Mandanten (Mandantenwechsel im Seitenkopf). API: `GET/PUT/DELETE /api/admin/billing/settings[/:settingKey]?level=global|tenant&viewTenantId=…` (Scope `settings:admin`).

Ändert jemand anderes denselben Wert, während Sie ihn bearbeiten, wird nichts überschrieben: Die Konsole zeigt beide Werte, und Sie entscheiden, welcher bleibt. Änderungen anderer erscheinen von selbst auf der geöffneten Seite, Ihre nicht gespeicherte Eingabe bleibt erhalten. Aufrufer der API können das Feld `version` einer Einstellung im Header `X-Entry-Version` mitsenden; hat sich die Einstellung seitdem geändert, ist die Antwort `409` mit dem Code `ENTRY_CHANGED`.

Der Seitenleisten-Bereich **Anbieter** enthält Zugangsdaten und Optionen der Provider, eine Kategorie pro Provider-Art: **Bereitstellung** (`HETZNER_API_TOKEN`, `DIGITALOCEAN_API_TOKEN`, `VULTR_API_KEY`, `LINODE_API_TOKEN`, `AWS_PROVISIONING_*`, `AZURE_PROVISIONING_*`, `DATAFOREST_*`), **DNS** (`BILLING_DEFAULT_DNS_PROVIDER`, Cloudflare-Einstellungen, bisherige Hostnamen-Zone), **Zahlung** (`STRIPE_*`), **Post** (`PINGEN_*`) und **Inkasso**. Innerhalb einer Kategorie sind die Einstellungen nach Provider gruppiert. Der Seitenleisten-Bereich **Add-ons** darunter hat je Add-on-Modul einen Tab mit dessen deklarierten Einstellungen, benannt nach dem Modul (z. B. **Container** `BILLING_CONTAINER_MANAGER_*`, **Antivirus** `BILLING_ANTIVIRUS_*`, **Updates** `BILLING_UPDATE_MANAGER_*`, **Netzwerk** `BILLING_NETWORK_MANAGER_*`, **Application Store** `BILLING_APP_STORE_*`). Der SSH-Schlüssel der Vorlagen-Repositories wird nur über die Umgebung gesetzt: `BILLING_APP_STORE_SSH_PRIVATE_KEY` (mit `BILLING_APP_STORE_SSH_KNOWN_HOSTS` für andere SSH-Hosts als github.com), siehe [Application Store](../features/application-store.md#vorlagen-repositories). Provider-Plugins und Add-on-Module können dort eigene Einstellungen ergänzen (siehe [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md#provider-einstellungen)).

Die Werte werden in `billing_settings_overrides` gespeichert und mit `ENCRYPTION_KEY` verschlüsselt (AES-256-GCM). Geheime Einstellungen sind nur schreibbar: Die API gibt ihre Werte nie zurück, und Mandanten-Administratoren ohne globalen Zugriff sehen die geerbten Werte nicht (nur, dass einer konfiguriert ist und auf welcher Ebene).

Schutzmechanismen für Mandanten:

- **SMTP**-Einstellungen eines Mandanten gelten nur als Gesamtpaket, wenn der Mandant einen eigenen `SMTP_HOST` setzt: Port, Benutzer, Passwort und `EMAIL_FROM` stammen dann ausschließlich von der Mandantenebene (Zugangsdaten der Bereitstellung werden nie an einen Mandanten-Server gesendet). Ohne eigenen Host des Mandanten werden SMTP- und Absender-Überschreibungen des Mandanten ignoriert, damit das Relay der Bereitstellung nicht unter beliebigen Absendern versenden kann. Ein SMTP-Server eines Mandanten muss auf öffentliche Adressen auflösen (keine privaten, Loopback- oder Link-Local-Netze) und Port 25, 465, 587 oder 2525 verwenden; die Verbindung wird auf die geprüfte Adresse festgelegt.
- Der **konsolidierte DATEV-Export** ignoriert Überschreibungen von Mandanten (es gelten nur `BILLING_DATEV_TENANT_CONFIG` des Betreibers, die Werte für alle Mandanten und die Umgebung). Die Nummernkreise für Debitoren und Kreditoren gelten für die gesamte Bereitstellung.

## Backend Billing Manager

### Anwendungskonfiguration

| Variable                             | Beschreibung                                                                                                                                                                                                                                                                                                                                                                                                                         | Standard                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `HOST`                               | HTTP-Bind-Adresse                                                                                                                                                                                                                                                                                                                                                                                                                    | `0.0.0.0`                                                                   |
| `PORT`                               | Port für HTTP / Socket.IO (`/api/`, `/socket/`, `/socket.io/`)                                                                                                                                                                                                                                                                                                                                                                       | `3200`                                                                      |
| `WEBSOCKET_NAMESPACE`                | Socket.IO-Namespace für den Dashboard-Status                                                                                                                                                                                                                                                                                                                                                                                         | `socket/billing`                                                            |
| `PROJECTS_WEBSOCKET_NAMESPACE`       | Socket.IO-Namespace für das Projekt-Board                                                                                                                                                                                                                                                                                                                                                                                            | `socket/projects`                                                           |
| `INVENTORY_WEBSOCKET_NAMESPACE`      | Socket.IO-Namespace für das Lager (Administratoren)                                                                                                                                                                                                                                                                                                                                                                                  | `socket/inventory`                                                          |
| `INVENTORY_REQUESTS_POLL_INTERVAL`   | Abfrageintervall (ms, 5000–120000), in dem Anforderungen von Mitarbeitenden gemeldet werden                                                                                                                                                                                                                                                                                                                                          | `15000`                                                                     |
| `ACTION_CENTER_WEBSOCKET_NAMESPACE`  | Socket.IO-Namespace für die Aufgabenzentrale (Administratoren und Manager)                                                                                                                                                                                                                                                                                                                                                           | `socket/action-center`                                                      |
| `NOTIFICATIONS_WEBSOCKET_NAMESPACE`  | Socket.IO-Namespace für Live-Benachrichtigungen (Toasts und Benachrichtigungszentrale der Console)                                                                                                                                                                                                                                                                                                                                   | `socket/notifications`                                                      |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | Tage, die eine gespeicherte Server-Benachrichtigung pro Person aufbewahrt wird (Verlauf der Benachrichtigungszentrale; Bereinigung alle 6 Stunden)                                                                                                                                                                                                                                                                                   | `30`                                                                        |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | Gespeicherte Server-Benachrichtigungen pro Person; die ältesten entfallen, wenn eine neue eintrifft                                                                                                                                                                                                                                                                                                                                  | `500`                                                                       |
| `WEBSOCKET_CORS_ORIGIN`              | CORS-Origins für WebSockets (durch Komma getrennt); Fallback auf `CORS_ORIGIN`, danach `*`                                                                                                                                                                                                                                                                                                                                           | nicht gesetzt (die App greift auf den Fallback zurück)                      |
| `NODE_ENV`                           | `development` oder `production`. Sicherheitslockerungen (Entwicklungsschlüssel für die Verschlüsselung, private Webhook-Ziele bzw. Webhook-Ziele über reines HTTP, Standardbenutzer für Bull Board, deaktiviertes Rate Limiting, offene Origin-Prüfungen, OIDC-Provider über reines HTTP, SMTP ohne STARTTLS) gelten nur, wenn der Wert ausdrücklich `development` oder `test` ist; nicht gesetzt oder unbekannt gilt als Produktion | `production` im Container-Image; `development` in der lokalen Compose-Datei |

**Migration:** `WEBSOCKET_PORT` wurde entfernt. Socket.IO teilt sich `PORT`. Betreiber müssen bestehende Stacks neu bereitstellen, damit nginx `/api/`, `/socket/` und `/socket.io/` an diesen Port weiterleitet.

### Aufgabenzentrale

Live-Aufgaben für Administratoren und Manager (siehe [Aufgabenzentrale](../features/action-center.md)). Die Intervalle werden auf ihre Wertebereiche begrenzt.

| Variable                                       | Beschreibung                                                                                      | Standard |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------- |
| `ACTION_CENTER_RECOMPUTE_DEBOUNCE_MS`          | Verzögerung (0–10000 ms) zwischen einer Änderung und der Neuberechnung (fasst Häufungen zusammen) | `400`    |
| `ACTION_CENTER_REVISION_POLL_INTERVAL_MS`      | Wie oft API-Prozesse in Valkey nach Änderungen anderer Prozesse sehen (500–60000)                 | `2000`   |
| `ACTION_CENTER_REFRESH_INTERVAL_MS`            | Vollständige Neuberechnung der beobachteten Bereiche für zeitabhängige Aufgaben (10000–3600000)   | `60000`  |
| `ACTION_CENTER_SESSION_REVALIDATE_INTERVAL_MS` | Erneute Prüfung verbundener Sitzungen (10000–600000)                                              | `60000`  |

### Datenbankkonfiguration

| Variable      | Beschreibung           | Standard    |
| ------------- | ---------------------- | ----------- |
| `DB_HOST`     | Datenbank-Host         | `localhost` |
| `DB_PORT`     | Datenbank-Port         | `5432`      |
| `DB_USERNAME` | Datenbank-Benutzername | `postgres`  |
| `DB_PASSWORD` | Datenbank-Passwort     | `postgres`  |
| `DB_DATABASE` | Datenbankname          | `postgres`  |

### Authentifizierung

| Variable                                            | Beschreibung                                                                                                                                                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTHENTICATION_METHOD`                             | Explizit: `api-key`, `mtls`, `users`, `oidc` oder `saml`. Ist der Wert nicht gesetzt, wird er abgeleitet (siehe DR-004; `mtls` wird nie abgeleitet); andere Werte führen beim Start zu einem Fehler                       |
| `STATIC_API_KEY`                                    | Statischer API-Schlüssel im Modus api-key                                                                                                                                                                                 |
| `STATIC_API_KEY_TENANT_ID`                          | Optionale Bindung der Authentifizierung per API-Schlüssel an einen Mandanten (siehe DR-002); im Modus mtls bindet sie Client-Zertifikate auf dieselbe Weise                                                               |
| `MTLS_CA_CERT` / `MTLS_CA_CERT_FILE`                | Modus mtls: PEM-Bundle der CA(s), die API-Client-Zertifikate ausstellen (erforderlich; ohne es schlägt der Start fehl). Siehe [Authentifizierung](../features/authentication.md#mtls-authentifizierung-client-zertifikat) |
| `MTLS_ALLOWED_FINGERPRINTS`                         | Modus mtls: optionale, durch Komma getrennte SHA-256-Fingerabdrücke, die sich authentifizieren dürfen                                                                                                                     |
| `MTLS_ALLOWED_SUBJECTS`                             | Modus mtls: optionale, durch Komma getrennte Common Names von Subjects, die sich authentifizieren dürfen (ein Zertifikat muss zu einer Erlaubnisliste passen, sobald eine davon gesetzt ist)                              |
| `MTLS_REVOKED_FINGERPRINTS`                         | Modus mtls: optionale, durch Komma getrennte SHA-256-Fingerabdrücke, die immer abgelehnt werden                                                                                                                           |
| `MTLS_ASSERTION_MAX_LIFETIME`                       | Modus mtls: maximale Gültigkeitsdauer einer Zertifikats-Assertion in Sekunden (Standard `300`, max. `3600`)                                                                                                               |
| `MTLS_ASSERTION_AUDIENCE`                           | Modus mtls: optional geforderter Wert `aud` von Zertifikats-Assertions                                                                                                                                                    |
| `MTLS_SERVER_CERT[_FILE]`, `MTLS_SERVER_KEY[_FILE]` | Modus mtls: optionaler HTTPS-Listener, der Client-Zertifikate anfordert (sonst reines HTTP hinter einem Proxy, der TLS terminiert)                                                                                        |
| `DISABLE_SIGNUP`                                    | Bei `true` ist die Selbstregistrierung im Modus users deaktiviert                                                                                                                                                         |
| `DISABLE_FORCE_LOGIN_2FA`                           | Bei `true` ist die 2FA bei der Anmeldung nur optional; ist der Wert nicht gesetzt oder `false`, erfordert jede Anmeldung im Modus users ein E-Mail-OTP oder ein eingerichtetes TOTP                                       |
| `PRODUCT_NAME`                                      | Bezeichnung des TOTP-Ausstellers in Authenticator-Apps (otpauth); Standard `Forepath`                                                                                                                                     |
| `JWT_SECRET`                                        | Erforderlich in den Modi users, oidc und saml (Sitzungen / PAT-Austausch)                                                                                                                                                 |
| `OIDC_*`                                            | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_TOKEN_VALIDATION`, `OIDC_AUDIENCE`, `OIDC_AUTHORIZED_PARTIES`, …                                                                                             |
| `TRUST_PROXY`                                       | Express `trust proxy` (Opt-in: Anzahl der Hops wie `1`, `loopback` oder eine Adressliste). Nur, wenn die API ausschließlich über den Proxy erreichbar ist                                                                 | Bevorzugen Sie adressbasierte Werte (`uniquelocal` oder das Subnetz des Proxys bzw. von Docker) gegenüber einer Anzahl von Hops, wenn der API-Port zusätzlich direkt veröffentlicht ist. |
| `EXTERNAL_AUTH_AUTO_PROVISION_TENANTS`              | Mandanten, in denen unbekannte OIDC- / SAML-Identitäten automatisch angelegt werden (Standard: alle; Liste oder `none`). Empfohlen bei mehreren Mandanten hinter einem IdP                                                |
| `OIDC_ALLOW_*`, `*_TRUST_EMAIL`                     | `OIDC_ALLOW_INSECURE_HTTP`, `OIDC_ALLOW_UNRESTRICTED_AUDIENCE` (Ausnahmen für die Produktion), `OIDC_TRUST_EMAIL` / `SAML_TRUST_EMAIL` (E-Mail-Adressen ohne `email_verified` vertrauen)                                  |
| `SAML_*`                                            | `SAML_IDP_SSO_URL`, `SAML_IDP_CERT`, `SAML_IDP_ISSUER`, `SAML_SP_ENTITY_ID`, `SAML_SP_ACS_URL`, `SAML_FRONTEND_CALLBACK_URL`, …                                                                                           |

Die vollständige Referenz der OIDC- und SAML-Variablen finden Sie unter **[Authentifizierung](../features/authentication.md)**.

### MCP-Server

| Variable      | Beschreibung                                                                                             | Standard |
| ------------- | -------------------------------------------------------------------------------------------------------- | -------- |
| `MCP_ENABLED` | `false` schaltet den [MCP-Server](../features/mcp-server.md) (`/api/mcp`) für die ganze Installation aus | `true`   |

### Mandantenfähigkeit

Abrechnungsdaten und Benutzer sind nach **`tenant_id`** getrennt. HTTP-Clients senden **`X-Tenant`**; die Billing Console hängt den Header über `environment.billing.tenantId` an (Standard `default`).

| Variable                   | Beschreibung                                                                                                                                                                                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TENANTS`                  | Durch Komma getrennte Mandanten-IDs, die für **`X-Tenant`** zulässig sind. Enthält `default`, sofern unten nicht deaktiviert. Nicht gesetzt bedeutet: nur `default`, sofern `default` zulässig ist.                                                                                                                                  |
| `TENANTS_ALLOW_DEFAULT`    | Bei `false` wird `default` aus der Erlaubnisliste ausgeschlossen, und fehlende, leere oder auf `default` gesetzte **`X-Tenant`**-Werte werden abgelehnt. Nicht gesetzt oder jeder andere Wert behält das bisherige Verhalten bei.                                                                                                    |
| `TENANTS_SHARED_NUMBERS`   | Bei `false` werden Rechnungs-, Abonnement-, Kunden-, Lieferanten- sowie DATEV-Debitoren- und -Kreditorennummern je Mandant vergeben (derselbe Wert kann in verschiedenen Mandanten vorkommen). Nicht gesetzt oder jeder andere Wert nutzt einen gemeinsamen Nummernpool (Standard). Siehe [Nummernkreise](../features/numbering.md). |
| `STATIC_API_KEY_TENANT_ID` | Zusammen mit **`STATIC_API_KEY`** gesetzt, werden Requests mit API-Schlüssel nur akzeptiert, wenn **`X-Tenant`** übereinstimmt.                                                                                                                                                                                                      |
| `BILLING_FRONTEND_URL`     | Basis-URL der Billing Console für den Mandanten `default` (Rücksprünge von Stripe).                                                                                                                                                                                                                                                  |
| `TENANT_FRONTEND_URLS`     | Console-URLs je Mandant: Paare `tenantId=https://…`, durch Komma getrennt.                                                                                                                                                                                                                                                           |

**Geltungsbereich des API-Schlüssels (akzeptiertes Risiko [DR-002](../security/accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt)):** Mit **`STATIC_API_KEY`** und **ohne** **`STATIC_API_KEY_TENANT_ID`** gewährt ein einziger Schlüssel der Bereitstellung **Administratorzugriff auf jeden Mandanten** in **`TENANTS`**, ausgewählt je Request über **`X-Tenant`**. Setzen Sie **`STATIC_API_KEY_TENANT_ID`**, um den Schlüssel an einen Mandanten zu binden, oder verwenden Sie **oidc** / **saml** / **users** für den interaktiven, mandantenübergreifenden Zugriff auf die Console.

### CORS und Rate Limiting

| Variable             | Beschreibung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CORS_ORIGIN`        | Zulässige CORS-Origins (durch Komma getrennt), mit Credentials (Refresh-Token-Cookie); der Preflight akzeptiert `X-CSRF-Token` und `X-Session-Transport`. **In der Produktion erforderlich** (und immer dann, wenn `NODE_ENV` nicht `development` / `test` ist). Nicht gesetzt in Entwicklung / Test: die lokalen Entwicklungsserver (`localhost` / `127.0.0.1` auf den Ports 4100-4103, 4200-4202, 4300, 4301, 4400, 4401, 4500) und andere Loopback-Origins. Ein wörtliches `*` erlaubt jede Origin ohne Credentials. |
| `RATE_LIMIT_ENABLED` | Rate Limiting aktivieren (Standard `true`, sofern `NODE_ENV` nicht `development` / `test` ist; ein nicht gesetztes `NODE_ENV` eingeschlossen)                                                                                                                                                                                                                                                                                                                                                                           |
| `RATE_LIMIT_TTL`     | Zeitfenster in Sekunden (Standard `60`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `RATE_LIMIT_LIMIT`   | Maximale Anzahl Requests je Zeitfenster (Standard `100`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### Verschlüsselung und Angaben zum Rechnungssteller

| Variable                                        | Beschreibung                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENCRYPTION_KEY`                                | Verschlüsselt sensible gespeicherte Daten (API-Tokens, Snapshots, Authentifizierungs- und Signatur-Secrets von Webhooks); base64-codierte 32 Byte. Erforderlich, sofern `NODE_ENV` nicht `development` / `test` ist (sonst schlägt der Start fehl). Werte, die sich nicht entschlüsseln lassen, führen zu einem Lesefehler, statt als leer gelesen zu werden                                                                                                          |
| `BILLING_ISSUER_*`                              | Rechtsträger auf Rechnungen und Empfänger öffentlicher Widerrufe (Name, USt-IdNr., Adresse, Bank); zugleich Fallback für Kopf- und Fußzeile des Brandings in E-Mails                                                                                                                                                                                                                                                                                                  |
| `BILLING_DEFAULT_PAYMENT_DUE_DAYS`              | Standard-Zahlungsbedingungen: Rechnungen sind innerhalb von N Tagen ab Rechnungsdatum zahlbar (Standard `14`, `0`–`365`). Tarife, Angebote und manuelle Rechnungen überschreiben den Wert; siehe [Zahlungs- und Lieferbedingungen](../features/document-terms.md)                                                                                                                                                                                                     |
| `BILLING_DEFAULT_DELIVERY_TERMS_CODE`           | Standard-Lieferbedingungen: eine Incoterms®-2020-Klausel (`EXW`, `FCA`, `CPT`, `CIP`, `DAP`, `DPU`, `DDP`, `FAS`, `FOB`, `CFR`, `CIF`) oder `CUSTOM`; leer bedeutet, dass keine gedruckt wird                                                                                                                                                                                                                                                                        |
| `BILLING_DEFAULT_DELIVERY_TERMS_PLACE`          | Benannter Ort für die Standard-Incoterms-Klausel (optional)                                                                                                                                                                                                                                                                                                                                                                                                           |
| `BILLING_DEFAULT_DELIVERY_TERMS_TEXT`           | Standard-Lieferbedingungen als Freitext; erforderlich, wenn der Code `CUSTOM` ist                                                                                                                                                                                                                                                                                                                                                                                     |
| `BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN`, `_DE` | Sprachvarianten der Freitext-Lieferbedingungen; ein Dokument verwendet die Variante seiner Sprache, sonst den einfachen Text ([Dokumentsprachen](../features/document-languages.md))                                                                                                                                                                                                                                                                                  |
| `BILLING_DEFAULT_LANGUAGE`                      | Standard-Ausgabesprache von Dokumenten und E-Mails (`en` oder `de`, Standard `en`), wenn das Profil des Empfängers keine Sprache hat ([Dokumentsprachen](../features/document-languages.md))                                                                                                                                                                                                                                                                          |
| `BILLING_OFFER_INVOICING_MODE`                  | Wann einmalige Positionen (Standard / Artikel) angenommener Angebote abgerechnet werden: `immediate` (Standard, bei Annahme), `delayed` (nach `BILLING_OFFER_INVOICE_DELAY_DAYS`) oder `manual` (zurückgehalten, bis ein Admin sie ausstellt). Angebote können dies überschreiben; beim Archivieren eingefroren                                                                                                                                                       |
| `BILLING_OFFER_INVOICE_DELAY_DAYS`              | Tage zwischen Erbringung und Rechnung bei verzögerter Angebotsabrechnung (1 bis 365, Standard `14`)                                                                                                                                                                                                                                                                                                                                                                   |
| `OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL`      | Wie oft zurückgehaltene Angebotsrechnungen mit erreichtem Ausstellungsdatum ausgestellt werden (Standard `300000`, 5 Minuten)                                                                                                                                                                                                                                                                                                                                         |
| `PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS`      | Stunden, bis ein Bestätigungscode für einen öffentlichen Widerruf abläuft (Standard `48`)                                                                                                                                                                                                                                                                                                                                                                             |
| `BILLING_TAX_RATE_STANDARD`                     | Überschreibung des Regelsteuersatzes für das Land des Rechnungsstellers, wenn der Eintrag in der EU-Tabelle fehlt (Standard `19`)                                                                                                                                                                                                                                                                                                                                     |
| `BILLING_TAX_RATE_REDUCED`                      | Überschreibung des ermäßigten Steuersatzes für das Land des Rechnungsstellers, wenn der Eintrag in der EU-Tabelle fehlt (Standard `7`)                                                                                                                                                                                                                                                                                                                                |
| `BILLING_OSS_REGISTERED`                        | Bei `true` gilt für EU-B2C immer die Umsatzsteuer des Bestimmungslands (die Erfassung der Schwelle von 10.000 € entfällt)                                                                                                                                                                                                                                                                                                                                             |
| `BILLING_OSS_THRESHOLD_EUR`                     | Nettoschwelle für grenzüberschreitende EU-B2C-Umsätze (Standard `10000`)                                                                                                                                                                                                                                                                                                                                                                                              |
| `BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT`       | Bei `true` berechnet ein Rechnungssteller außerhalb der EU bei EU-B2B die Umsatzsteuer des Kundenlands statt standardmäßig keine Umsatzsteuer                                                                                                                                                                                                                                                                                                                         |
| `BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS`      | Tage nach der Bereitstellung (oder dem Neustart durch eine Preismigration), in denen ein gesetzlicher Widerruf möglich ist (Standard `14`)                                                                                                                                                                                                                                                                                                                            |
| `FILE_STORAGE_PROVIDER`                         | Aktives Backend für den Dateispeicher: `local` (Standard) oder `s3` (S3-kompatibel: AWS, R2, B2, Ceph, MinIO, …)                                                                                                                                                                                                                                                                                                                                                      |
| `FILE_STORAGE_ROOT`                             | Kanonisches Stammverzeichnis für `local`; die Bereiche liegen unter `{root}/customer/*`, `{root}/supplier/*`, `{root}/export/datev` (Compose-Standard `/data`)                                                                                                                                                                                                                                                                                                        |
| `FILE_STORAGE_LEGACY_MIGRATION_ENABLED`         | Ist der Wert nicht `false`, kopiert der Start nicht leere ältere Stammverzeichnisse aus der Umgebung in die bisherigen flachen Segmente (standardmäßig aktiviert; nur `local`)                                                                                                                                                                                                                                                                                        |
| `FILE_STORAGE_LAYOUT_MIGRATION_ENABLED`         | Ist der Wert nicht `false`, migriert der Start die bisherigen Segmente in die Struktur customer/supplier/export (standardmäßig aktiviert; local + S3)                                                                                                                                                                                                                                                                                                                 |
| `FILE_STORAGE_LAYOUT_DUAL_READ_ENABLED`         | Ist der Wert nicht `false`, greifen Lesezugriffe auf die bisherigen Segmente zurück, wenn der neue Pfad fehlt (standardmäßig aktiviert)                                                                                                                                                                                                                                                                                                                               |
| `BILLING_FILE_SIGNING_KEYS`                     | Schlüsselbund für die HMAC-Signaturen gespeicherter Dateien: `kid:secret,kid:secret,...` (Schlüssel-ID `A-Za-z0-9_.-`, bis zu 32 Zeichen; Secret mindestens 16 Zeichen; ungültige Einträge werden mit einer Warnung ignoriert). Der erste Schlüssel signiert v2-Signaturen, die seine Schlüssel-ID nennen, alle Schlüssel prüfen. Zum Rotieren einen neuen Schlüssel an den Anfang setzen und die alten behalten, solange damit signierte Dateien prüfbar sein müssen |
| `BILLING_FILE_SIGNING_SECRET`                   | Ursprüngliches einzelnes HMAC-Secret (v1-Signaturen). Ohne Schlüsselbund signiert es weiterhin; mit Schlüsselbund prüft es nur noch zuvor erstellte v1-Signaturen. Die Produktion startet nicht, wenn weder dieses noch `BILLING_FILE_SIGNING_KEYS` gesetzt ist                                                                                                                                                                                                       |
| `FILE_STORAGE_S3_BUCKET`                        | Erforderlich bei `FILE_STORAGE_PROVIDER=s3`: Name des Buckets                                                                                                                                                                                                                                                                                                                                                                                                         |
| `FILE_STORAGE_S3_ACCESS_KEY_ID`                 | Erforderlich bei `s3`: Access Key                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `FILE_STORAGE_S3_SECRET_ACCESS_KEY`             | Erforderlich bei `s3`: Secret Key                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `FILE_STORAGE_S3_REGION`                        | S3-Region (Standard `auto`; richten Sie sich nach der Dokumentation Ihres Anbieters)                                                                                                                                                                                                                                                                                                                                                                                  |
| `FILE_STORAGE_S3_ENDPOINT`                      | Eigener S3-API-Endpunkt für Anbieter außer AWS (R2, B2, Ceph, MinIO, …)                                                                                                                                                                                                                                                                                                                                                                                               |
| `FILE_STORAGE_S3_FORCE_PATH_STYLE`              | `true`/`false`; Standard `true`, wenn ein Endpunkt gesetzt ist, sonst `false`                                                                                                                                                                                                                                                                                                                                                                                         |
| `FILE_STORAGE_S3_KEY_PREFIX`                    | Optionales Präfix für Objektschlüssel (z. B. `decabill/prod`)                                                                                                                                                                                                                                                                                                                                                                                                         |
| `BILLING_INVOICE_PDF_STORAGE_PATH`              | **Veraltet.** Ältere Migrationsquelle für Rechnungs-PDFs (bisher `/data/invoices`)                                                                                                                                                                                                                                                                                                                                                                                    |
| `BILLING_SKIP_FILE_CACHE`                       | Überspringt bei `true` den Datei-Cache für PDFs                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `PDF_RENDERER_ALLOWED_HOSTS`                    | Durch Komma getrennte Hosts, von denen der PDF-Renderer (Headless Chromium) per HTTPS laden darf; jeder andere Request außer `data:`-URLs wird blockiert, und JavaScript ist deaktiviert. Standard `fonts.googleapis.com,fonts.gstatic.com` (Webfonts der Vorlagen); leer = überhaupt kein Netzwerkzugriff                                                                                                                                                            |
| `PDF_RENDERER_NO_SANDBOX`                       | `false` startet Chromium mit Sandbox. Standard: `--no-sandbox` (die meisten Container laufen als root ohne User Namespaces, in denen die Sandbox nicht starten kann)                                                                                                                                                                                                                                                                                                  |
| `BILLING_SPOOLER_RETENTION_DAYS`                | Tage, die abgeschlossene Spool-Jobs (`completed`, `failed`, `cancelled`) und ihre Dateien aufbewahrt werden (Standard `7`, `1`–`365`). Siehe [Spooler](../features/spooler.md)                                                                                                                                                                                                                                                                                        |

### Automatische tägliche Preisneuberechnung

Nächtliche Aktualisierung der Katalogpreise von Tarifen, die dafür freigeschaltet sind, beim Provider. Siehe [Automatische tägliche Preisneuberechnung](../features/automatic-price-recalculation.md). Mit `BILLING_PRICE_RECALC_ENABLED=false` vollständig deaktiviert (kein Koordinator wird registriert).

| Variable                        | Beschreibung                                                           | Standard        |
| ------------------------------- | ---------------------------------------------------------------------- | --------------- |
| `BILLING_PRICE_RECALC_ENABLED`  | Zentraler Hauptschalter für den nächtlichen Job zur Preisneuberechnung | `true`          |
| `BILLING_PRICE_RECALC_CRON`     | BullMQ-Cron für den Koordinator                                        | `0 0 * * *`     |
| `BILLING_PRICE_RECALC_TIMEZONE` | Zeitzone für Cron und Ausführungsdatum (`YYYY-MM-DD`)                  | `Europe/Berlin` |

Die Freischaltung je Plan erfolgt weiterhin über `autoRecalculatePriceDaily` (Standard `false`) in der API bzw. Oberfläche für Tarife.

### DATEV-EXTF-Export

Monatliche DATEV-Exporte im Format Buchungsstapel (Kategorie 21) mit optionalem PDF-Belegpaket. Mit `BILLING_DATEV_EXPORT_ENABLED=false` vollständig deaktiviert (keine Jobs, Administrationsrouten liefern 404, die Billing Console blendet die DATEV-Seite über die Capabilities aus).

| Variable                                       | Beschreibung                                                                                                                                                                                          | Standard                         |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `BILLING_DATEV_EXPORT_ENABLED`                 | Zentraler Hauptschalter                                                                                                                                                                               | `true`                           |
| `BILLING_DATEV_EXPORT_STORAGE_PATH`            | **Veraltet.** Ältere Migrationsquelle für DATEV-ZIP-Dateien                                                                                                                                           | _(nicht gesetzt)_                |
| `BILLING_DATEV_EXPORT_CRON`                    | BullMQ-Cron für den monatlichen Koordinator (am 1. des Monats)                                                                                                                                        | `0 0 1 * *`                      |
| `BILLING_DATEV_EXPORT_TIMEZONE`                | Zeitzone für Cron und die Berechnung des Vormonatszeitraums                                                                                                                                           | `Europe/Berlin`                  |
| `BILLING_DATEV_CONSULTANT_NUMBER`              | DATEV-Beraternummer (für den Export je Mandant erforderlich)                                                                                                                                          | -                                |
| `BILLING_DATEV_CLIENT_NUMBER`                  | DATEV-Mandantennummer (für den Export je Mandant erforderlich)                                                                                                                                        | -                                |
| `BILLING_DATEV_CHART_OF_ACCOUNTS`              | `SKR03` oder `SKR04`                                                                                                                                                                                  | `SKR03`                          |
| `BILLING_DATEV_ACCOUNT_LENGTH`                 | Sachkontenlänge im EXTF-Header                                                                                                                                                                        | `4`                              |
| `BILLING_DATEV_REVENUE_ACCOUNT_STANDARD`       | Erlöskonto für 19 % (Standard SKR03 `8400`, SKR04 `4400`)                                                                                                                                             | Umgebung / Kontenrahmen-Standard |
| `BILLING_DATEV_REVENUE_ACCOUNT_REDUCED`        | Erlöskonto für 7 % (Standard SKR03 `8300`, SKR04 `4300`)                                                                                                                                              | Umgebung / Kontenrahmen-Standard |
| `BILLING_DATEV_DEBTOR_ACCOUNT_START`           | Erste Debitorennummer des Nummernkreises                                                                                                                                                              | `10000`                          |
| `BILLING_DATEV_DEBTOR_ACCOUNT_END`             | Letzte Debitorennummer des Nummernkreises                                                                                                                                                             | `69999`                          |
| `BILLING_DATEV_CREDITOR_ACCOUNT_START`         | Erste Kreditorennummer des Nummernkreises                                                                                                                                                             | `70000`                          |
| `BILLING_DATEV_CREDITOR_ACCOUNT_END`           | Letzte Kreditorennummer des Nummernkreises                                                                                                                                                            | `99999`                          |
| `BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD`       | Aufwandskonto für den Regelsteuersatz (Standard SKR03 `4900`)                                                                                                                                         | Umgebung / Kontenrahmen-Standard |
| `BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED`        | Aufwandskonto für den ermäßigten Steuersatz                                                                                                                                                           | Umgebung / Kontenrahmen-Standard |
| `BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE` | Aufwandskonto für Reverse Charge                                                                                                                                                                      | Umgebung / Kontenrahmen-Standard |
| `BILLING_DATEV_EXPENSE_ACCOUNT_OSS`            | Aufwandskonto für OSS                                                                                                                                                                                 | Umgebung / Kontenrahmen-Standard |
| `BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY`  | Aufwandskonto für Drittländer                                                                                                                                                                         | Umgebung / Kontenrahmen-Standard |
| `BILLING_DATEV_EXPENSE_BU_KEY_STANDARD`        | Überschreibt den BU-Schlüssel für Aufwand zum Regelsteuersatz                                                                                                                                         | leer                             |
| `BILLING_DATEV_EXPENSE_BU_KEY_REDUCED`         | Überschreibt den BU-Schlüssel für Aufwand zum ermäßigten Steuersatz                                                                                                                                   | leer                             |
| `BILLING_DATEV_BU_KEY_STANDARD`                | Überschreibt den BU-Schlüssel für den Regelsteuersatz (leer bei Automatikkonten)                                                                                                                      | leer                             |
| `BILLING_DATEV_BU_KEY_REDUCED`                 | Überschreibt den BU-Schlüssel für den ermäßigten Steuersatz                                                                                                                                           | leer                             |
| `BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS`       | PDF-Belegpaket und Beleglink in den Buchungsstapel aufnehmen                                                                                                                                          | `true`                           |
| `BILLING_DATEV_EXPORT_DICTATION_ABBR`          | Diktatkürzel im EXTF-Header                                                                                                                                                                           | `DEC`                            |
| `BILLING_DATEV_FISCAL_YEAR_START_MONTH`        | Wirtschaftsjahresbeginn (1-12)                                                                                                                                                                        | `1`                              |
| `BILLING_DATEV_TENANT_CONFIG`                  | JSON-Map mit DATEV-Überschreibungen je Mandant (und optional `unified`)                                                                                                                               | -                                |
| `BILLING_DATEV_UNIFIED_EXPORT_ENABLED`         | Aktiviert den mandantenübergreifenden konsolidierten Monatsexport                                                                                                                                     | `false`                          |
| `TENANTS_ALLOW_GLOBAL_VIEWS`                   | Durch Komma getrennte Mandanten-IDs, die mandantenübergreifende Administrationsansichten nutzen dürfen (konsolidierter DATEV-Export, Mandantenwechsel in Datei-Explorer und Administrationsübersicht) | `default`, wenn nicht gesetzt    |

Exporte je Mandant sind auf den **`X-Tenant`** des Requests beschränkt (oder auf `viewTenantId` der Administration, wenn globale Ansichten erlaubt sind). Konsolidierte Exporte fassen alle konfigurierten Mandanten zusammen, sind aber nur von Betreibermandanten auf der Erlaubnisliste (`TENANTS_ALLOW_GLOBAL_VIEWS`) aus zugänglich. Dieselbe Erlaubnisliste regelt den Zugang zum [Datei-Explorer](../features/file-explorer.md) der Administration. Prüfen Sie Beispielexporte mit dem **DatevFormatPruefProgramm**, bevor Sie sie produktiv übergeben.

Die Debitorennummern folgen **`TENANTS_SHARED_NUMBERS`** (standardmäßig gemeinsam). Die Kreditorennummern (Verbindlichkeiten gegenüber Lieferanten) folgen in `billing_datev_creditor_accounts` denselben Regeln. Bei gemeinsamen Nummern führen überlappende Debitoren- oder Kreditorenbereiche je Mandant nicht zu Kollisionen der Eindeutigkeit; mit `TENANTS_SHARED_NUMBERS=false` können überlappende Bereiche in konsolidierten Exporten kollidieren (Warnung beim Start). Siehe [Nummernkreise](../features/numbering.md).

Die JSON-Überschreibungen je Mandant in `BILLING_DATEV_TENANT_CONFIG` akzeptieren auch `creditorAccountStart`, `creditorAccountEnd`, `expenseAccountStandard`, `expenseAccountReduced`, `expenseBuKeyStandard` und verwandte Aufwandsfelder. Siehe [Lieferantenrechnungen](../features/supplier-invoices.md).

### Buchhaltung

Doppelte Buchführung, Import von Bank- und Zahlungsanbieter-Auszügen, Umsatzsteuer-Voranmeldungen und gesetzliche Exporte (siehe [Buchhaltung](../features/accounting.md)). Ausgeschaltet, sofern nicht `BILLING_ACCOUNTING_ENABLED=true` gesetzt ist **und** die Angaben zum Rechnungssteller vollständig sind (`BILLING_ISSUER_NAME`, `…_ADDRESS_LINE1`, `…_POSTAL_CODE`, `…_CITY`, `…_COUNTRY`); andernfalls liefern die Routen 404, es werden keine Buchhaltungs-Jobs eingeplant, und die Console blendet den Bereich aus.

| Variable                                          | Beschreibung                                                                                                                                    | Standard                                             |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `BILLING_ACCOUNTING_ENABLED`                      | Hauptschalter                                                                                                                                   | `false`                                              |
| `BILLING_ACCOUNTING_COUNTRY`                      | Länderprofil (ISO-Code); Fallback `*` = generisches IFRS-Profil                                                                                 | `BILLING_ISSUER_COUNTRY`                             |
| `BILLING_ACCOUNTING_CHART_TEMPLATE`               | Vorlage des ersten Kontenrahmens (muss zum Profil gehören, z. B. `DE-SKR04`)                                                                    | Standard des Profils (`DE-SKR03`)                    |
| `BILLING_ACCOUNTING_METHOD`                       | `accrual` oder `cash`                                                                                                                           | `accrual`                                            |
| `BILLING_ACCOUNTING_VAT_BASIS`                    | `invoice` (Soll) oder `payment` (Ist)                                                                                                           | `invoice`                                            |
| `BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH`      | Erster Monat des Geschäftsjahres (1–12)                                                                                                         | `BILLING_DATEV_FISCAL_YEAR_START_MONTH` oder `1`     |
| `BILLING_ACCOUNTING_START_DATE`                   | Beginn der Buchführung (`YYYY-MM-DD`); frühere offene Posten werden zu Eröffnungssalden                                                         | Beginn des laufenden Geschäftsjahres                 |
| `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`          | Buchungs- und Berichtswährung (bekannter ISO-4217-Code); für alle Mandanten mit gemeinsamen Büchern identisch (wird erzwungen)                  | `EUR`                                                |
| `BILLING_ACCOUNTING_TIMEZONE`                     | Zeitzone, mit der Zeitstempel in Buchungsdaten umgewandelt werden                                                                               | `BILLING_DATEV_EXPORT_TIMEZONE` oder `Europe/Berlin` |
| `BILLING_ACCOUNTING_VAT_RETURN_PERIOD`            | Standardzeitraum der Umsatzsteuer-Voranmeldung in der Console (`month`, `quarter`, `year`)                                                      | `month`                                              |
| `BILLING_ACCOUNTING_FX_SOURCE`                    | `ecb` (Referenzkurse abrufen) oder `manual`                                                                                                     | `ecb`                                                |
| `BILLING_ACCOUNTING_ECB_RATES_URL`                | HTTPS-URL des täglichen EZB-Feeds                                                                                                               | EZB `eurofxref-daily.xml`                            |
| `BILLING_ACCOUNTING_FX_CRON`                      | Zeitplan für den Kursabruf (Europe/Berlin)                                                                                                      | `30 16 * * 1-5`                                      |
| `BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS`         | Nachholen bzw. erneutes Versuchen fehlgeschlagener Buchungen                                                                                    | `900000`                                             |
| `BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON`          | Abgleich der Salden beim Zahlungsanbieter (Stripe)                                                                                              | `15 * * * *`                                         |
| `BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES`        | Maximale Größe eines hochgeladenen Kontoauszugs (≤ 200 MB)                                                                                      | `52428800`                                           |
| `BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD`         | Mindestwert für den automatischen Abgleich (0–1)                                                                                                | `0.9`                                                |
| `BILLING_ACCOUNTING_ASSET_GWG_LIMIT`              | Grenze für geringwertige Wirtschaftsgüter (Sofortabschreibung)                                                                                  | `800`                                                |
| `BILLING_ACCOUNTING_ASSET_POOL_ENABLED`           | Deutscher Sammelposten                                                                                                                          | `false`                                              |
| `BILLING_ACCOUNTING_ASSET_POOL_LOWER` / `…_UPPER` | Wertgrenzen des Sammelpostens                                                                                                                   | `250` / `1000`                                       |
| `BILLING_ISSUER_TAX_NUMBER`                       | Steuernummer (DE/AT Steuernummer, NL/BE/LU/ES/IT/CH/GB Umsatzsteuerregistrierung) – erforderlich für die nationalen Umsatzsteuer-Voranmeldungen | -                                                    |
| `BILLING_ISSUER_SIREN`                            | Französische SIREN (9 Ziffern) – erforderlich für FEC                                                                                           | -                                                    |
| `BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS`      | Buchungen aus Kontoauszugszeilen in DATEV-Exporte aufnehmen (auch je Mandant: `includeBankPostings`)                                            | `true`                                               |
| `BILLING_EINVOICE_FORMAT`                         | Standardformat für E-Rechnungen des Rechnungsstellers (siehe [E-Rechnungsformate](../features/e-invoice-formats.md))                            | nach Land des Rechnungsstellers                      |
| `BILLING_DEFAULT_CURRENCY`                        | Standardwährung für neue Abrechnungsprofile (bei der Anlage gespeichert) und für Preise auf der Landingpage                                     | `EUR`                                                |
| `BILLING_DOCUMENT_LOGO`                           | PDF-Logo: base64-codierte `data:`-Bild-URI (siehe [Dokument-Branding](../features/document-branding.md))                                        | kein Logo                                            |
| `BILLING_DOCUMENT_BRAND_COLOR`                    | Akzentfarbe in PDFs (`#rrggbb`)                                                                                                                 | `#32a852`                                            |

`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`, `BILLING_ACCOUNTING_FX_SOURCE`, `BILLING_ACCOUNTING_ECB_RATES_URL` und `BILLING_ACCOUNTING_FX_CRON` gelten auch **ohne Buchhaltung**: Berichte rechnen Belege in Fremdwährung in die funktionale Währung des Mandanten um, und der EZB-Job läuft immer dann, wenn ein Mandant die Buchhaltung oder eine funktionale Währung außer EUR nutzt oder ein Beleg in einer anderen Währung als EUR existiert (reine EUR-Installationen stellen keine ausgehende Verbindung her). Der erste Abruf liest neben dem konfigurierten Tages-Feed einmalig den Feed mit dem Verlauf der letzten 90 Tage (Nachbefüllung). Kurse lassen sich auf der Console-Seite _Wechselkurse_ prüfen, festlegen und abrufen (siehe [Buchhaltung: Wechselkurse ohne Buchhaltung](../features/accounting.md#wechselkurse-ohne-buchhaltung)).

### Kostenrechnung

Kostenstellen für das interne Controlling (siehe [Kostenrechnung](../features/cost-accounting.md)). Einstellungskategorie **Kostenrechnung** in der Console; funktioniert mit und ohne Buchhaltung.

| Variable                                   | Beschreibung                                                                                                            | Standard     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------ |
| `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN`  | Mandanteneinstellung: alle aktiven Umlageschlüssel für den Vormonat automatisch buchen                                  | `false`      |
| `BILLING_COST_CENTER_ALLOCATION_CRON`      | Zeitplan des automatischen Umlage-Jobs (`BILLING_ACCOUNTING_TIMEZONE`, Standard `Europe/Berlin`); Neustart erforderlich | `30 3 5 * *` |
| `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS` | Intervall des Catch-up-Jobs, der Belege auf Kostenstellen bucht (ms); Neustart erforderlich                             | `300000`     |

### Fuhrpark

Fahrzeuge, Fahrtenbuch, Karten und Geocoding (siehe [Fahrzeuge und Fahrtenbuch](../features/vehicles.md#einstellungen)). Einstellungskategorie **Fuhrpark** in der Console; funktioniert ohne Buchhaltung, Kostenstellen und Geocoding.

| Variable                                        | Beschreibung                                                                                                                                           | Standard                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `BILLING_VEHICLE_TRIP_EDIT_DAYS`                | Mandanteneinstellung: Tage, in denen ein Fahrtenbucheintrag frei bearbeitbar bleibt; spätere Änderungen erfordern eine Begründung (`0` bis `365`)      | `7`                                              |
| `BILLING_VEHICLE_POSITION_RETENTION_DAYS`       | Mandanteneinstellung: Tage, die Positionen ohne Fahrt aufbewahrt werden (`0` bewahrt sie dauerhaft auf)                                                | `30`                                             |
| `BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS` | Mandanteneinstellung: Monate bis zur nächsten Führerscheinkontrolle (`1` bis `60`)                                                                     | `6`                                              |
| `BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT`          | Mandanteneinstellung: Aufwandskonto für Tankeinträge ohne Fahrzeugkonto (sonst Rolle `vehicle_costs`, sonst das Standard-Aufwandskonto)                | –                                                |
| `BILLING_SHIPPING_REVENUE_ACCOUNT`              | Mandanteneinstellung: Erlöskonto für Versandkosten mit inländischer Umsatzsteuer (Journal und DATEV-Export); leer bucht sie wie die Waren              | –                                                |
| `BILLING_VEHICLE_ATTACHMENT_MAX_BYTES`          | Maximale Größe eines Fotos oder Dokuments im Fuhrpark (Byte, bis 40 MB)                                                                                | `20971520`                                       |
| `BILLING_REFERENCE_DOCUMENT_MAX_BYTES`          | Maximale Größe eines Referenzdokuments (Bestellung des Kunden, Beleg zur Lieferantenrechnung; Byte)                                                    | `15728640`                                       |
| `BILLING_GEOCODING_ENABLED`                     | Adresssuche und Rückwärtssuche über den Backend-Proxy; `false` = Orte auf der Karte auswählen                                                          | `true`                                           |
| `BILLING_GEOCODING_URL`                         | Nominatim-Server (HTTPS); verweisen Sie auf eine selbst gehostete Instanz                                                                              | `https://nominatim.openstreetmap.org`            |
| `BILLING_GEOCODING_USER_AGENT`                  | Identifizierender User-Agent, der an den Geocoding-Server gesendet wird (Nutzungsrichtlinie)                                                           | `Decabill-Fleet/1.0 (self-hosted)`               |
| `BILLING_GEOCODING_EMAIL`                       | Optionale Kontakt-E-Mail-Adresse, die mit Geocoding-Requests gesendet wird                                                                             | –                                                |
| `BILLING_MAP_TILE_URL`                          | URL-Vorlage für Kartenkacheln (HTTPS); erlauben Sie deren Host in `CSP_IMG_SRC_EXTRA` der Console                                                      | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` |
| `BILLING_MAP_ATTRIBUTION`                       | Quellenangabe auf den Karten                                                                                                                           | `© OpenStreetMap contributors`                  |
| `BILLING_VEHICLE_REMINDERS_CRON`                | Zeitplan des täglichen Jobs für fällige und überfällige Termine `vehicle-reminders.coordinator` (`BILLING_ACCOUNTING_TIMEZONE`); Neustart erforderlich | `15 6 * * *`                                     |

### Stripe und Zahlungsanbieter

Die `STRIPE_*`-Einstellungen stehen in der Console unter **Anbieter → Zahlung** (Gruppe **Stripe**).

| Variable                                       | Beschreibung                                                                                                                                                                                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BILLING_DEFAULT_PAYMENT_PROCESSOR`            | Standard-Zahlungsanbieter (Standard `stripe`)                                                                                                                                                                                                               |
| `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`          | Mindestbetrag des Rechnungssaldos für Checkout- bzw. Zahlungsmittel-Belastungen in EUR (Standard `1`). Abrechnungstag und „Jetzt abrechnen“ halten offene Posten unterhalb dieses zahlbaren Gesamtbetrags ebenfalls bis zum nächsten Abrechnungstag zurück. |
| `STRIPE_SECRET_KEY`                            | Geheimer Stripe-API-Schlüssel                                                                                                                                                                                                                               |
| `STRIPE_WEBHOOK_SECRET`                        | Signatur-Secret für Stripe-Webhooks                                                                                                                                                                                                                         |
| `STRIPE_CHECKOUT_SUCCESS_URL`                  | Weiterleitung nach erfolgreichem Checkout                                                                                                                                                                                                                   |
| `STRIPE_CHECKOUT_CANCEL_URL`                   | Weiterleitung nach abgebrochenem Checkout                                                                                                                                                                                                                   |
| `INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL`      | Intervall des Koordinators für automatische Zahlungen in ms (Standard 60000)                                                                                                                                                                                |
| `BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS`        | Verzögerung nach dem 1. Fehlschlag einer automatischen Zahlung (Standard 1 Tag)                                                                                                                                                                             |
| `BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS`        | Verzögerung nach dem 2. Fehlschlag einer automatischen Zahlung (Standard 3 Tage)                                                                                                                                                                            |
| `BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS` | Sicherheitsverzögerung für ausstehende bzw. SCA-pflichtige Off-Session-Belastungen und für das Zurückstellen bei unvollständigem Profil (Standard 15 Minuten)                                                                                               |
| `DYNAMIC_PAYMENT_PROCESSORS`                   | Durch Komma getrennte Pakete zusätzlicher Zahlungsanbieter                                                                                                                                                                                                  |
| `DYNAMIC_BILLING_PROVIDER_METADATA`            | Pakete mit zusätzlichen Metadaten für Abrechnungs-Provider                                                                                                                                                                                                  |
| `DYNAMIC_POSTAL_PROVIDERS`                     | Durch Komma getrennte Pakete zusätzlicher Postversand-Provider (optional; siehe [Postversand](../features/postal-delivery.md))                                                                                                                              |
| `DYNAMIC_COLLECTION_PROVIDERS`                 | Durch Komma getrennte Pakete zusätzlicher Inkasso-Provider (optional; der Provider `manual` ist integriert; siehe [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md#inkasso-provider))                                                  |
| `DYNAMIC_DNS_PROVIDERS`                        | Durch Komma getrennte Pakete zusätzlicher DNS-Provider (optional; Cloudflare ist eingebaut; siehe [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md#dns-provider))                                                                      |
| `DYNAMIC_PROVIDERS_FAIL_FAST`                  | Bricht den Start ab, wenn ein kritischer dynamischer Provider fehlschlägt                                                                                                                                                                                   |
| `DYNAMIC_PROVIDER_PLUGIN_PATH`                 | Stammverzeichnis der Plugins (z. B. `/var/lib/forepath/provider-plugins`)                                                                                                                                                                                   |
| `DYNAMIC_PROVIDER_PLUGIN_INSTALL`              | Ziele für `npm install` beim Start des Containers                                                                                                                                                                                                           |
| `DECABILL_CONTRIBUTORS`                        | Pakete, die neben der Anwendung geladen werden, durch Kommas getrennt (optional, siehe [Pakete](../features/packages.md))                                                                                                                                   |
| `DECABILL_CONTRIBUTORS_CONFIRMED`              | Prüfsummen von Paketen ohne vertrauenswürdige Signatur, die laufen dürfen                                                                                                                                                                                   |
| `CONTRIBUTOR_TRUSTED_KEYS`                     | Öffentliche Schlüssel (PEM) von Herausgebern, deren Pakete ohne Rückfrage laufen                                                                                                                                                                            |

### E-Mail (SMTP)

Transaktionale E-Mails laufen über BullMQ (`email-deliver`). Siehe [E-Mail-Benachrichtigungen](../features/email-notifications.md).

| Variable                      | Beschreibung                                                                                                                                              | Lokaler Standard    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `SMTP_HOST`                   | Host des SMTP-Servers (erforderlich, um den Versand zu aktivieren)                                                                                        | `mailhog`           |
| `SMTP_PORT`                   | SMTP-Port                                                                                                                                                 | `1025`              |
| `SMTP_USER`                   | SMTP-Benutzername. Mit Zugangsdaten erfordern andere Ports als `465` STARTTLS; Relays ohne Authentifizierung verzichten nur in Entwicklung / Test auf TLS | leer                |
| `SMTP_PASSWORD`               | SMTP-Passwort                                                                                                                                             | leer                |
| `EMAIL_FROM`                  | Absenderadresse (Envelope From)                                                                                                                           | `noreply@localhost` |
| `EMAIL_COMPANY_NAME`          | Markenname in Kopf- und Fußzeile der E-Mails (Fallback auf `BILLING_ISSUER_NAME`)                                                                         | leer                |
| `EMAIL_COMPANY_ADDRESS_LINE1` | Adresszeile 1 in der Fußzeile (Fallback auf `BILLING_ISSUER_ADDRESS_LINE1`)                                                                               | leer                |
| `EMAIL_COMPANY_POSTAL_CODE`   | Postleitzahl in der Fußzeile (Fallback auf `BILLING_ISSUER_POSTAL_CODE`)                                                                                  | leer                |
| `EMAIL_COMPANY_CITY`          | Ort in der Fußzeile (Fallback auf `BILLING_ISSUER_CITY`)                                                                                                  | leer                |
| `EMAIL_COMPANY_COUNTRY`       | Land in der Fußzeile als ISO-2-Code (Fallback auf `BILLING_ISSUER_COUNTRY`)                                                                               | leer                |
| `EMAIL_COMPANY_VAT_ID`        | USt-IdNr. in der Fußzeile (Fallback auf `BILLING_ISSUER_VAT_ID`)                                                                                          | leer                |
| `EMAIL_COMPANY_EMAIL`         | Kontakt-E-Mail-Adresse in der Fußzeile (Fallback auf `BILLING_ISSUER_EMAIL`)                                                                              | leer                |

Ist `EMAIL_COMPANY_*` nicht gesetzt, greift Decabill in der Regel auf `BILLING_ISSUER_*` zurück, damit das Branding von Rechnungen und E-Mails übereinstimmt.

### Dokumente und E-Signaturen

Mandanteneinstellungen von [Dokumente und E-Signaturen](../features/documents-and-signatures.md), Kategorie **Dokumente** in der Console.

| Variable                              | Beschreibung                                                                                              | Standard  |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------- |
| `DOCUMENT_DEFAULT_EXPIRY_DAYS`        | Frist für die Unterzeichnung neuer Dokumente in Tagen (1 bis 365)                                         | `30`      |
| `DOCUMENT_REMINDER_FIRST_DAYS`        | Tage von der Einladung bis zur ersten Erinnerung (1 bis 90)                                               | `3`       |
| `DOCUMENT_REMINDER_INTERVAL_DAYS`     | Tage zwischen weiteren Erinnerungen (1 bis 90)                                                            | `5`       |
| `DOCUMENT_ALLOW_PAPER_DEFAULT`        | Papierunterschriften bei neuen Dokumenten erlaubt                                                         | `false`   |
| `DOCUMENT_SIGNING_CONSENT_TEXT`       | Einwilligungstext auf der Signaturseite (bis zu 4.000 Zeichen); Varianten `_EN` / `_DE` je Sprache        | eingebaut |
| `DOCUMENT_SIGNING_CODE_TTL_MINUTES`   | Gültigkeit der per E-Mail gesendeten Signaturcodes (5 bis 60)                                             | `15`      |
| `DOCUMENT_PLATFORM_KEY_ROTATION_DAYS` | Alter, nach dem der Plattformsiegel-Schlüssel automatisch rotiert wird (30 bis 3650)                      | `365`     |
| `DOCUMENT_SIGNER_KEY_VALIDITY_DAYS`   | Gültigkeit der Unterzeichnerschlüssel; Erneuerung bei der nächsten Unterschrift nach Ablauf (30 bis 3650) | `730`     |

Signaturschlüssel werden je Mandant bei der ersten Verwendung erzeugt und mit `ENCRYPTION_KEY` verschlüsselt gespeichert. Admins rotieren den Plattformsiegel-Schlüssel manuell mit `POST /admin/billing/signing-keys/platform/rotate` (ältere Dokumente bleiben prüfbar) und laden die Stammzertifikate über `GET /admin/billing/signing-keys/root-certificates` herunter.

### Postversand

Versand von Rechnungen, Gutschriften und Angeboten als physische Briefe. Alle Variablen sind Mandanteneinstellungen, sodass jeder Mandant ein eigenes Konto beim Provider nutzen kann. Die allgemeinen Optionen stehen in der Console-Kategorie **Postversand**, die `PINGEN_*`-Zugangsdaten unter **Anbieter → Post** (Gruppe **Pingen**). Siehe [Postversand](../features/postal-delivery.md).

| Variable                          | Beschreibung                                                                                                                      | Standard     |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `BILLING_DEFAULT_POSTAL_PROVIDER` | Typ des Postversand-Providers für Briefe (integriert: `pingen`; weitere über `DYNAMIC_POSTAL_PROVIDERS`)                          | `pingen`     |
| `BILLING_POSTAL_COVER_PAGE`       | Ein Deckblatt mit der Empfängeradresse im Sichtfenster des Umschlags voranstellen (`false` sendet nur die Seiten des Dokuments)   | `true`       |
| `BILLING_POSTAL_ADDRESS_POSITION` | Position des Adressfensters: `left` (DIN 5008, EU-Fensterumschläge) oder `right` (Schweizer Fensterumschläge)                     | `left`       |
| `PINGEN_ENVIRONMENT`              | `production` oder `staging` (Sandbox von Pingen: Briefe werden nie gedruckt oder verschickt)                                      | `production` |
| `PINGEN_CLIENT_ID`                | Client-ID der Pingen-API-App (Client Credentials)                                                                                 | leer         |
| `PINGEN_CLIENT_SECRET`            | Client Secret der Pingen-API-App (geheime Einstellung)                                                                            | leer         |
| `PINGEN_ORGANISATION_ID`          | UUID der Pingen-Organisation                                                                                                      | leer         |
| `PINGEN_WEBHOOK_SIGNING_KEY`      | Signaturschlüssel der Pingen-Webhooks (20 bis 32 Buchstaben und Ziffern; geheime Einstellung). Ohne ihn werden Webhooks abgelehnt | leer         |
| `PINGEN_DELIVERY_PRODUCT`         | `fast`, `cheap`, `bulk`, `premium` oder `registered` (Pingen wählt das passende Produkt für das Zielland)                         | `cheap`      |
| `PINGEN_PRINT_MODE`               | `simplex` oder `duplex`                                                                                                           | `simplex`    |
| `PINGEN_PRINT_SPECTRUM`           | `color` oder `grayscale`                                                                                                          | `grayscale`  |

Briefe stehen in einem Mandanten zur Verfügung, sobald `PINGEN_CLIENT_ID`, `PINGEN_CLIENT_SECRET` und eine gültige `PINGEN_ORGANISATION_ID` gesetzt sind (für den Standard-Provider `pingen`). Auch Mahnungen lassen sich als Briefe versenden.

### Mahnwesen

Mahnungen, Verzugszinsen, Bestellsperre und Leistungssperre bei überfälligen Rechnungen. Alle Variablen sind Mandanteneinstellungen (Console-Kategorie **Mahnwesen**); die Mahnstufen selbst bearbeiten Sie unter **Administration → Mahnwesen → Mahnstufen**. Siehe [Mahnwesen und Inkasso](../features/dunning.md).

| Variable                                     | Beschreibung                                                                                                                                                                                                      | Standard   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `DUNNING_MODE`                               | `off` (keine neuen Mahnfälle), `proposal` (fällige Mahnungen werden Administratoren zur Freigabe vorgeschlagen) oder `automatic` (der Job stellt sie aus und versendet sie per E-Mail)                            | `proposal` |
| `DUNNING_MIN_AMOUNT`                         | Rechnungen mit einem geringeren offenen Saldo erhalten keinen Mahnfall                                                                                                                                            | `0`        |
| `DUNNING_INTEREST_RULE`                      | `off`, `de_bgb_288` (Basiszinssatz + 5 bzw. + 9 Prozentpunkte für Verbraucher bzw. Unternehmen), `eu_late_payment` (EZB-Referenzzinssatz + 8 Prozentpunkte, nur gewerbliche Schuldner) oder `fixed`               | `off`      |
| `DUNNING_INTEREST_FIXED_RATE_PERCENT`        | Vereinbarter Jahreszinssatz für `fixed` (`0` bis `100`)                                                                                                                                                           | leer       |
| `DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT`    | Neuerer Basis- bzw. Referenzzinssatz als in der integrierten Tabelle (`-10` bis `50`)                                                                                                                             | leer       |
| `DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM` | Beginn der Überschreibung (`YYYY-01-01` oder `YYYY-07-01`)                                                                                                                                                        | leer       |
| `DUNNING_FLAT_FEE_BUSINESS`                  | Gewerblichen Schuldnern im Verzug die Pauschale von 40 EUR berechnen (EUR-Rechnungen, einmal je Rechnung)                                                                                                         | `false`    |
| `DUNNING_ORDER_BLOCK_THRESHOLD`              | `off`, eine Stufe `1` bis `9` oder `collection`: Kunden mit einer Rechnung auf dieser oder einer höheren Stufe (oder im Inkasso) können nicht bestellen, keine Angebote annehmen und keine Konfigurationen ändern | `off`      |
| `DUNNING_SUSPENSION_THRESHOLD`               | `off`, eine Stufe `1` bis `9` oder `collection`: Beim Erreichen werden die bereitgestellten Services des Kunden gesperrt (automatisch aufgehoben, sobald das Mahnverfahren erledigt ist)                          | `off`      |

### Inkasso

Übergabe von Rechnungen, die unbezahlt bleiben, an ein Inkassounternehmen. Alle Variablen sind Mandanteneinstellungen (Console-Kategorie **Inkasso**). Siehe [Mahnwesen und Inkasso](../features/dunning.md#übergabe-an-das-inkasso).

| Variable                              | Beschreibung                                                                                                                               | Standard |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `COLLECTION_MODE`                     | `manual` (Rechnungen werden als bereit aufgelistet, Administratoren übergeben sie) oder `automatic` (der Mahn-Job übergibt sie)            | `manual` |
| `COLLECTION_HANDOVER_GRACE_DAYS`      | Tage nach Ablauf der Frist der letzten Mahnung, bevor eine Rechnung zur Übergabe ans Inkasso bereitsteht (`0` bis `365`)                   | `0`      |
| `BILLING_DEFAULT_COLLECTION_PROVIDER` | Typ des Inkasso-Providers (integriert: `manual`; weitere über `DYNAMIC_COLLECTION_PROVIDERS`)                                              | `manual` |
| `COLLECTION_AGENCY_NAME`              | Name des Inkassounternehmens, angezeigt am Fall und in der E-Mail mit der Fallakte                                                         | leer     |
| `COLLECTION_AGENCY_EMAIL`             | Der manuelle Provider sendet die Fallakte (PDF und JSON) per E-Mail an diese Adresse; ohne sie laden Administratoren die Fallakte herunter | leer     |

### Bereitstellung und DNS

Console-Bereich **Anbieter** (Kategorien **Bereitstellung** und **DNS**). Siehe [DNS](../features/dns-manager.md).

| Variable                             | Beschreibung                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `HETZNER_API_TOKEN`                  | API-Token für Hetzner (Standard für alle Servicetypen)                                                                                                                                                       |
| `DIGITALOCEAN_API_TOKEN`             | API-Token für DigitalOcean (Standard für alle Servicetypen)                                                                                                                                                  |
| `VULTR_API_KEY`                      | Vultr-API-Schlüssel (Standard für alle Servicetypen)                                                                                                                                                         |
| `LINODE_API_TOKEN`                   | Akamai-(Linode-)API-Token (Standard für alle Servicetypen)                                                                                                                                                   |
| `AWS_PROVISIONING_ACCESS_KEY_ID`     | AWS-Zugriffsschlüssel-ID (Standard für alle Servicetypen)                                                                                                                                                    |
| `AWS_PROVISIONING_SECRET_ACCESS_KEY` | Geheimer AWS-Zugriffsschlüssel (Standard für alle Servicetypen)                                                                                                                                              |
| `AZURE_PROVISIONING_TENANT_ID`       | Azure-Mandanten-ID (Standard für alle Servicetypen)                                                                                                                                                          |
| `AZURE_PROVISIONING_CLIENT_ID`       | Azure-Client-ID (Standard für alle Servicetypen)                                                                                                                                                             |
| `AZURE_PROVISIONING_CLIENT_SECRET`   | Azure-Clientgeheimnis (Standard für alle Servicetypen)                                                                                                                                                       |
| `AZURE_PROVISIONING_SUBSCRIPTION_ID` | Azure-Abonnement-ID (Standard für alle Servicetypen)                                                                                                                                                         |
| `DATAFOREST_API_TOKEN`               | dataforest-API-Token (Standard für alle Servicetypen)                                                                                                                                                        |
| `DATAFOREST_PROJECT_ID`              | dataforest-Projekt-ID (Standard für alle Servicetypen)                                                                                                                                                       |
| `BILLING_DEFAULT_DNS_PROVIDER`       | DNS-Provider für neue Zonen und Kundendomains (eingebaut: `cloudflare`; weitere über `DYNAMIC_DNS_PROVIDERS`). Mandanteneinstellung, Standard `cloudflare`                                                   |
| `CLOUDFLARE_API_TOKEN`               | API-Token für Cloudflare. Mandanteneinstellung, kein Neustart. Berechtigungen: **Zone → DNS → Edit** für die verwalteten Zonen; **Zone → Zone → Edit** auf dem Konto zum Anlegen und Löschen von Kundenzonen |
| `CLOUDFLARE_ACCOUNT_ID`              | Cloudflare-Konto (32 Hex-Zeichen) für neue Zonen; nur zum Anlegen von Zonen nötig. Mandanteneinstellung                                                                                                      |
| `CLOUDFLARE_ZONE_ID`                 | Bisherige Konfiguration: Zone der Service-Hostnamen, wenn der Mandant keine Hostnamen-Zone hat. Mandanteneinstellung                                                                                         |
| `DNS_BASE_DOMAIN`                    | Bisherige Konfiguration: Basisdomain der Service-Hostnamen, wenn der Mandant keine Hostnamen-Zone hat (Standard `spirde.com`). Mandanteneinstellung                                                          |

DNS-Zonen einschließlich der Hostnamen-Zone verwalten Sie unter **Administration → Anbieter → DNS**. Beim Start übernimmt ein Mandant ohne DNS-Zonen `CLOUDFLARE_ZONE_ID` und `DNS_BASE_DOMAIN` einmalig als Hostnamen-Zone; danach werden die beiden bisherigen Einstellungen für neue Services nicht mehr gelesen.

Limits und Ablauf von Kundendomains (`BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER`, `BILLING_DNS_PENDING_DOMAIN_DAYS`) sind Einstellungen des Add-ons DNS, siehe [DNS](../features/dns-manager.md).

Überschreibungen der Zugangsdaten der Cloud-Provider je Servicetyp konfigurieren Sie in der Billing Console unter **Administration → Anbieter → Anbieter-Standardwerte**. Die Überschreibungen werden mit `ENCRYPTION_KEY` verschlüsselt (AES-256-GCM) in der Datenbank gespeichert. Ist für einen Servicetyp nichts gesetzt, gelten die oben genannten globalen Umgebungsvariablen. Unvollständige Sätze werden übergangen und nie mit den globalen Werten gemischt. Ein Provider ohne vollständigen Satz ist nicht nutzbar, siehe [Nutzbare Provider](../features/customer-provider-selection.md#nutzbare-provider). Nötige Berechtigungen je Provider: [Server-Bereitstellung](../features/server-provisioning.md#unterstützte-provider).

Die SSH-Sicherheitslage bei der Bereitstellung ist im akzeptierten Risiko **[DR-001](../security/accepted-risks.md#dr-001-bereitstellungs-ssh-skript-vorlagen)** dokumentiert.

#### Abruf von Skripten

| Variable                                    | Standard | Zweck                                                                                                                                                                                                  |
| ------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BILLING_PUBLIC_API_URL`                    | leer     | Öffentliche `https:`-Basis-URL der Billing-API inklusive globalem Präfix (z. B. `https://billing.example.com/api`). Neue Server von Anbietern mit `supportsRemoteUserData` rufen ihr Skript darüber ab |
| `BILLING_SCRIPT_REMOTE_DELIVERY`            | `true`   | `false` belässt jedes Skript in den User-Data des Anbieters                                                                                                                                            |
| `BILLING_SCRIPT_PAYLOAD_TTL_MINUTES`        | `60`     | Wie lange eine Payload abgerufen werden kann (5 bis 1440); bestätigte Payloads werden früher gelöscht                                                                                                  |
| `SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL` | `300000` | Intervall des Koordinators, der abgelaufene Payloads löscht                                                                                                                                            |
| `SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL`  | `60000`  | Intervall des Koordinators, der fällige Wiederholungen fehlgeschlagener Serverlöschungen ausführt                                                                                                      |

Die früheren Namen `BILLING_CLOUD_INIT_REMOTE_DELIVERY`, `BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES` und `CLOUD_INIT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL` (vor der Umbenennung von „Cloud-Init-Konfigurationen“ in „Skripte“) gelten weiter, solange der neue Name nicht gesetzt ist; der Billing Manager protokolliert beim Start eine Warnung. In der Console gespeicherte Überschreibungen unter den alten Namen werden migriert. `DYNAMIC_CLOUD_INIT_MODULES` wird ebenso in `DYNAMIC_SCRIPT_MODULES` übernommen.

Ist `BILLING_PUBLIC_API_URL` leer, bleiben alle Skripte wie bisher in den User-Data. Siehe [Server-Bereitstellung](../features/server-provisioning.md) (Abruf der User-Data).

#### Node-Agent

| Variable                                    | Standard             | Zweck                                                                                                                                                        |
| ------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BILLING_NODE_AGENT_DELIVERY`               | `true`               | Neue Server von Anbietern mit `supportsNodeAgent` erhalten den Node-Agent; er führt die Skripte und spätere Vorgänge aus (benötigt `BILLING_PUBLIC_API_URL`) |
| `BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES` | `120`                | Gültigkeit des einmaligen Enrollment-Tokens (10 bis 2880)                                                                                                    |
| `BILLING_NODE_AGENT_KEY_ROTATION_DAYS`      | `7`                  | Intervall der Rotation des Identitätsschlüssels                                                                                                              |
| `BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS`  | `90`                 | Stille, nach der ein Agent als offline gilt (Vorgänge nutzen dann SSH)                                                                                       |
| `BILLING_NODE_AGENT_HEARTBEAT_SECONDS`      | `30`                 | Heartbeat-Intervall                                                                                                                                          |
| `BILLING_NODE_AGENT_METRICS_SECONDS`        | `300`                | Intervall der Host-Metriken                                                                                                                                  |
| `BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` | `30`                 | Aufbewahrung der Host-Metriken                                                                                                                               |
| `BILLING_NODE_AGENT_ACTION_TTL_HOURS`       | `24`                 | Verfall eingeplanter Vorgänge, die kein Agent abgeholt hat                                                                                                   |
| `BILLING_NODE_AGENT_LISTEN_PORT`            | `17443`              | Port des eigenen TLS-Listeners des Agents                                                                                                                    |
| `BILLING_NODE_AGENT_SOCKET_URL`             | leer                 | https-URL, mit der sich Agents verbinden (Standard: Ursprung von `BILLING_PUBLIC_API_URL` + `/socket/node-agents`)                                           |
| `NODE_AGENT_WEBSOCKET_NAMESPACE`            | `socket/node-agents` | Socket.IO-Namespace der Agents (Neustart erforderlich)                                                                                                       |
| `NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL` | `60000`              | Intervall des Wartungs-Coordinators der Node-Agents                                                                                                          |
| `BILLING_NODE_AGENT_BUNDLE_PATH`            | Image-Layout         | Pfad zu `agent.cjs` (nur Entwicklung; das Image liefert `/app/node-agent/agent.cjs`)                                                                         |

Siehe [Node-Agent](../features/node-agent.md).

### Registrare für Domains

Alle sind Mandanteneinstellungen unter **Administration → Einstellungen** und gelten ohne Neustart. Zugangsdaten lassen sich auch am Servicetyp oder in einem Kundenkonto hinterlegen, siehe [Domains](../features/domains.md#registrare).

| Variable                                                            | Beschreibung                                                                                                                  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `OPENSRS_USERNAME`, `OPENSRS_API_KEY`                               | Reseller-Konto und privater Schlüssel bei OpenSRS. Die Adresse der Installation muss bei OpenSRS freigegeben sein             |
| `DYNADOT_API_KEY`, `DYNADOT_API_SECRET`                             | API-Schlüssel und Secret bei Dynadot                                                                                          |
| `RESELLERINTERFACE_USERNAME`, `RESELLERINTERFACE_PASSWORD`          | API-Benutzer bei ResellerInterface                                                                                            |
| `CLOUDFLARE_REGISTRAR_API_TOKEN`, `CLOUDFLARE_REGISTRAR_ACCOUNT_ID` | Token und Konto bei Cloudflare für den Registrar (getrennt vom DNS-Token)                                                     |
| `OPENSRS_SANDBOX`, `DYNADOT_SANDBOX`, `RESELLERINTERFACE_SANDBOX`   | `true`: Testsystem des Registrars (Standard `false`)                                                                          |
| `BILLING_DOMAIN_RENEWAL_LEAD_DAYS`                                  | Tage vor dem Ablauf, an denen eine Domain verlängert wird (Standard `14`, 2 bis 60)                                           |
| `BILLING_DOMAIN_MIN_BALANCE`                                        | Aufgabe für das Team unter diesem Guthaben bei einem Registrar (Standard `0`: nie)                                            |
| `BILLING_OUTBOUND_ADDRESSES`                                        | Adressen, von denen die Anfragen kommen, durch Kommas getrennt; für Kunden, deren Registrar nur freigegebene Adressen annimmt |

### Scheduler-Intervalle (BullMQ-Koordinatoren)

Diese Variablen steuern die Wiederholungsintervalle der **Koordinatoren** in Millisekunden:

| Variable                                         | Standard        | Zweck                                                                                                            |
| ------------------------------------------------ | --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `BILLING_SCHEDULER_INTERVAL`                     | `60000`         | Koordinator für die Abonnementabrechnung                                                                         |
| `BILLING_SCHEDULER_BATCH_SIZE`                   | `100`           | Batch-Größe für Abrechnungsläufe                                                                                 |
| `EXPIRATION_SCHEDULER_INTERVAL`                  | `60000`         | Ablauf von Abonnements                                                                                           |
| `EXPIRATION_SCHEDULER_BATCH_SIZE`                | `100`           | Batch-Größe für den Ablauf                                                                                       |
| `WITHDRAWAL_SCHEDULER_INTERVAL`                  | `60000`         | Rückbau nach Widerruf eines Abonnements                                                                          |
| `WITHDRAWAL_SCHEDULER_BATCH_SIZE`                | `100`           | Batch-Größe für Widerrufe                                                                                        |
| `INSTANT_CANCEL_SCHEDULER_INTERVAL`              | `60000`         | Rückbau nach sofortiger Kündigung durch Administratoren                                                          |
| `INSTANT_CANCEL_SCHEDULER_BATCH_SIZE`            | `100`           | Batch-Größe für sofortige Kündigungen                                                                            |
| `PROVISIONING_SCHEDULER_INTERVAL`                | `30000`         | Bereitstellung von Servern für Abonnements                                                                       |
| `PROVISIONING_SCHEDULER_BATCH_SIZE`              | `100`           | Batch-Größe für die Bereitstellung                                                                               |
| `CONFIG_CHANGE_SCHEDULER_INTERVAL`               | `30000`         | Konfigurationsänderung während der Laufzeit eines Abonnements                                                    |
| `CONFIG_CHANGE_SCHEDULER_BATCH_SIZE`             | `100`           | Batch-Größe des Koordinators für Konfigurationsänderungen                                                        |
| `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS`            | `900000`        | Rückforderung hängender Konfigurationsänderungen (15 min)                                                        |
| `BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS`           | `120000`        | Timeout für SSH-Skripte von Add-ons während der Laufzeit bzw. beim Rückbau                                       |
| `BILLING_ADDON_METRICS_COLLECT_INTERVAL`         | `300000`        | Add-on-Metrikskripte per SSH                                                                                     |
| `BILLING_ADDON_METRICS_RETENTION_DAYS`           | `30`            | Aufbewahrung der Add-on-Messwerte (Tage)                                                                         |
| `BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL`     | `60000`         | Intervall der Nutzungserfassung von Container (ms, 15 s bis 24 h)                                                |
| `BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY`  | `3`             | Parallele Server bei der Erfassung von Container                                                                 |
| `BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS` | `30`            | Aufbewahrung der Container-Nutzungswerte (Tage)                                                                  |
| `BILLING_ANTIVIRUS_COLLECT_INTERVAL`             | `300000`        | Abruf des Antivirus-Status (ms)                                                                                  |
| `BILLING_ANTIVIRUS_COLLECT_CONCURRENCY`          | `3`             | Parallele Abrufe des Antivirus-Status                                                                            |
| `BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS`          | `90`            | Aufbewahrung der Scan-Historie (Tage)                                                                            |
| `BILLING_ANTIVIRUS_DATABASE_MIRROR`              | (leer)          | Optionaler eigener Mirror der ClamAV-Datenbank (`https://`-URL)                                                  |
| `BILLING_UPDATE_MANAGER_CHECK_INTERVAL`          | `21600000`      | Prüfung auf ausstehende Updates durch das Add-on Updates (ms)                                                    |
| `BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY`       | `3`             | Parallele Update-Prüfungen                                                                                       |
| `BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS`      | `90`            | Aufbewahrung der Vorgangshistorie des Add-ons Updates (Tage)                                                     |
| `BILLING_NETWORK_MANAGER_COLLECT_INTERVAL`       | `900000`        | Abruf des Netzwerkstatus (ms)                                                                                    |
| `BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY`    | `3`             | Parallele Abrufe des Netzwerkstatus                                                                              |
| `BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS`  | `90`            | Aufbewahrung der Änderungshistorie des Add-ons Netzwerk (Tage)                                                   |
| `BILLING_APP_STORE_RECONCILE_INTERVAL`           | `30000`         | Warteschlange des Application Stores (Installationen, Updates, Entfernungen, ms)                                 |
| `BILLING_APP_STORE_COLLECT_INTERVAL`             | `300000`        | Status der Installationen des Application Stores (ms)                                                            |
| `BILLING_APP_STORE_REFRESH_MINUTES`              | `360`           | Aktualisierung der Vorlagen-Repositories des Application Stores (Minuten)                                        |
| `BILLING_BACKUPS_INTERVAL`                       | `30000`         | Backup-Worker: startet und verfolgt Backups und Wiederherstellungen (ms)                                         |
| `BILLING_BACKUPS_CONCURRENCY`                    | `5`             | Vom Backup-Worker gleichzeitig kontaktierte Server                                                               |
| `BILLING_BACKUPS_TIMEZONE`                       | `Europe/Berlin` | Zeitzone des beim Aktivieren angelegten nächtlichen Plans                                                        |
| `BILLING_BACKUPS_MAX_HOURS`                      | `24`            | Längste Laufzeit eines Backups oder einer Wiederherstellung (Stunden)                                            |
| `BILLING_BACKUPS_HISTORY_DAYS`                   | `90`            | Aufbewahrung fehlgeschlagener und abgebrochener Backups im Verlauf (Tage)                                        |
| `BILLING_BACKUPS_SAFETY_DAYS`                    | `14`            | Aufbewahrung der Sicherheits-Backups vor einer Wiederherstellung (Tage)                                          |
| `BILLING_ALERTS_MAX_CHANNELS`                    | `20`            | Alarme: Kanäle je Kunde neben der Login-E-Mail                                                                   |
| `BILLING_ALERTS_MAX_PRESETS`                     | `20`            | Alarme: Vorlagen je Kunde                                                                                        |
| `BILLING_ALERTS_MAX_RULES`                       | `50`            | Alarme: Eigene Alarme und Alarme aus Vorlagen je Service                                                         |
| `BILLING_ALERTS_MESSAGES_PER_HOUR`               | `60`            | Alarme: Nachrichten je Kanal und Stunde                                                                          |
| `BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR`      | `200`           | Alarme: Nachrichten je Kunde und Stunde, über alle Kanäle                                                        |
| `BILLING_ALERTS_HISTORY_DAYS`                    | `90`            | Alarme: Ältere beendete Alarme und Nachrichten werden gelöscht                                                   |
| `BILLING_ALERTS_CONCURRENCY`                     | `4`             | Alarme: Gleichzeitig geprüfte Services                                                                           |
| `BILLING_ALERTS_PROVIDER_CALLS`                  | `30`            | Alarme: Anfragen an Provider innerhalb einer Minute; jeder gelesene Zeitraum zählt                               |
| `REMINDER_SCHEDULER_INTERVAL`                    | `3600000`       | Verlängerungserinnerungen                                                                                        |
| `REMINDER_SCHEDULER_BATCH_SIZE`                  | `100`           | Batch-Größe für Erinnerungen                                                                                     |
| `REMINDER_DAYS`                                  | `3`             | Tage vor der Verlängerung, an denen erinnert wird                                                                |
| `BACKORDER_RETRY_INTERVAL_MS`                    | `60000`         | Koordinator für erneute Versuche bei Nachbestellungen                                                            |
| `BACKORDER_RETRY_BATCH_SIZE`                     | `100`           | Batch-Größe für Nachbestellungen                                                                                 |
| `INVOICE_OVERDUE_SCHEDULER_INTERVAL`             | `86400000`      | Koordinator für überfällige Rechnungen                                                                           |
| `INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE`           | `100`           | Batch-Größe für überfällige Rechnungen                                                                           |
| `DUNNING_SCHEDULER_INTERVAL`                     | `3600000`       | Koordinator für das Mahnwesen (Mahnfälle, Mahnungen, Zinsen, Übergabe, Sperren)                                  |
| `DUNNING_SCHEDULER_BATCH_SIZE`                   | `100`           | Seitengröße des Mahnwesen-Koordinators (Rechnungen je Abfrage)                                                   |
| `OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL`       | `86400000`      | Rechnungsstellung für offene Posten                                                                              |
| `SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL`         | `86400000`      | Aktualisierung von Abonnementpositionen                                                                          |
| `SPOOLER_COORDINATOR_INTERVAL`                   | `60000`         | Spooler: verlorene bzw. hängende Jobs erneut einreihen, abgeschlossene Jobs nach Ablauf der Aufbewahrung löschen |
| `DOCUMENT_REMINDERS_SCHEDULER_INTERVAL`          | `3600000`       | Signaturerinnerungen laufender Dokumente                                                                         |
| `DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL`         | `900000`        | Ablauf nicht rechtzeitig abgeschlossener Dokumente                                                               |
| `DOCUMENT_COMPLETION_RETRY_INTERVAL`             | `300000`        | Wiederholung von Dokumentabschlüssen, die in `completing` hängen (Beanspruchung älter als 10 Minuten)            |
| `STATUS_POLL_INTERVAL`                           | `15000`         | Regelmäßige Abfrage des Dashboard-Status                                                                         |

Der DATEV-Export nutzt einen **Cron**-Koordinator (nicht `everyMs`):

| Name des Koordinator-Jobs  | Umgebungsvariablen                                           | Standardzeitplan        |
| -------------------------- | ------------------------------------------------------------ | ----------------------- |
| `datev-export.coordinator` | `BILLING_DATEV_EXPORT_CRON`, `BILLING_DATEV_EXPORT_TIMEZONE` | `0 0 1 * *` (monatlich) |

Wird nur registriert, wenn `BILLING_DATEV_EXPORT_ENABLED=true` gesetzt ist. Ist die Funktion deaktiviert, entfernt der Scheduler beim Start veraltete wiederkehrende Jobs.

Queue-Rollen und Job-Namen finden Sie unter **[Hintergrund-Jobs](./background-jobs.md)**.

## Frontend-Anwendungen (Express SSR)

**decabill-frontend-billing-console** und **decabill-frontend-docs** nutzen die gemeinsame Express-Schicht für `GET /config` und die Sicherheits-Header.

### Laufzeitkonfiguration (`CONFIG`)

| Variable                     | Beschreibung                                                                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONFIG`                     | URL einer entfernten JSON-Datei, die zur Laufzeit über `/config` eingemischt wird (Beispiele im Repository: `configs/<domain>/billing.json`, `landingpage.json`)                                               |
| `CONFIG_ALLOWED_HOSTS`       | Erlaubnisliste der Hostnamen für `CONFIG`. **In der Produktion erforderlich**, wenn `CONFIG` gesetzt ist                                                                                                       |
| `CONSOLE_PARTS_API_URL`      | Nur Billing Console: Adresse der API des Billing Managers, von der der Server die [Seiten von Paketen](../features/packages.md) holt. Standard: `billing.urls.restApi` aus `CONFIG`                            |
| `CONFIG_ALLOW_INSECURE_HTTP` | Erlaubt bei `true` `http://`-URLs für CONFIG in der Produktion (Standard `false`)                                                                                                                              |
| `CONFIG_ALLOW_INTERNAL_HOST` | Erlaubt bei `true` private bzw. Loopback-Ziele für CONFIG (Standard `false`)                                                                                                                                   |
| `CONFIG_FETCH_TIMEOUT_MS`    | Timeout für den Abruf (Standard `10000`)                                                                                                                                                                       |
| `CONFIG_FETCH_MAX_BYTES`     | Maximale Größe der Response (Standard `262144`)                                                                                                                                                                |
| `CONFIG_JSON_MAX_DEPTH`      | Maximale Verschachtelungstiefe des JSON (Standard `12`)                                                                                                                                                        |
| `CONFIG_JSON_MAX_KEYS`       | Maximale Anzahl JSON-Schlüssel (Standard `512`)                                                                                                                                                                |
| `CONFIG_CACHE_TTL_MS`        | TTL des prozessinternen Caches für erfolgreiche CONFIG-Abrufe in ms (Standard `60000`; `0` deaktiviert ihn). Wird auch beim Einfügen der vorgewärmten Konfiguration in die `index.html` der Console verwendet. |

Die Links zu Impressum, Nutzungsbedingungen, Datenschutzerklärung und Statusseite (Anmeldeseiten, unterer Rand der Konsolenseiten, Ende der Dokumentationsseiten) kommen aus `cookieConsent.urls` (`legalDisclosure`, `terms`, `privacyPolicy`, `status`). Installationen mit eigenen Rechtstexten setzen dort ihre URLs; ein leerer Text blendet einen Link aus. In Apps mit Cookie-Hinweis folgt ein Link „Cookie-Einstellungen“, der den Hinweis erneut öffnet; er entfällt, wenn `cookieConsent.enabled` auf `false` steht. Der Statuslink steht auch in der Fußzeile der Landingpage.

### Content Security Policy (Express)

| Variable                | Beschreibung                                                                                                                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CSP_ENFORCE`           | Die CSP wird standardmäßig erzwungen; `false` sendet sie nur im Report-only-Modus (siehe DR-003)                                                                                                                              |
| `CSP_ALLOW_UNSAFE_EVAL` | `true` ergänzt `script-src` um `'unsafe-eval'` (standardmäßig aus)                                                                                                                                                            |
| `CSP_CONNECT_SRC_EXTRA` | Zusätzliche Origins für `connect-src` (mit den WebSocket-Gegenstücken); erforderlich für Origins der Abrechnungs-API, die nicht in der Laufzeit-`CONFIG` stehen                                                               |
| `CSP_SCRIPT_SRC_EXTRA`  | Zusätzliche Origins für `script-src` (auch in `connect-src` erlaubt)                                                                                                                                                          |
| `CSP_STYLE_SRC_EXTRA`   | Zusätzliche Origins für `style-src`                                                                                                                                                                                           |
| `CSP_IMG_SRC_EXTRA`     | Zusätzliche Origins für `img-src`; der Compose-Standard erlaubt die Kartenkacheln der Fuhrparkseiten (`https://tile.openstreetmap.org`); setzen Sie Ihren Kachel-Host, wenn `BILLING_MAP_TILE_URL` auf einen anderen verweist |
| `CSP_FONT_SRC_EXTRA`    | Zusätzliche Origins für `font-src`                                                                                                                                                                                            |
| `CSP_WORKER_SRC_EXTRA`  | Zusätzliche Origins für `worker-src`                                                                                                                                                                                          |
| `CSP_FRAME_SRC_EXTRA`   | Zusätzliche Origins für `frame-src`                                                                                                                                                                                           |
| `CSP_DEFAULT_SRC_EXTRA` | Zusätzliche Origins für `default-src`                                                                                                                                                                                         |
| `CSP_BASE_URI_EXTRA`    | Zusätzliche Origins für `base-uri`                                                                                                                                                                                            |
| `CSP_FRAME_ANCESTORS`   | Vollständige Überschreibung von `frame-ancestors`                                                                                                                                                                             |

`script-src` besteht aus `'self'`, einer Nonce pro Response, die der Server in jedes `<script>` des ausgelieferten HTML einfügt (und als `ngCspNonce` an `<app-root>`), sowie dem Hash des `onload`-Handlers für das kritische CSS von Angular; `'unsafe-inline'` und `'unsafe-eval'` gibt es nicht. `style-src` behält `'unsafe-inline'`. `connect-src` erlaubt `'self'`, die Origins aller URLs in der Laufzeit-`CONFIG` (Abrechnungs-API, WebSocket, OIDC-Issuer) mit ihren `ws(s)`- / `http(s)`-Gegenstücken, die Script-Hosts und `CSP_CONNECT_SRC_EXTRA`; eine pauschale Freigabe für `https:` / `wss:` gibt es nicht (nur `NODE_ENV=development` / `test` ergänzt Schema-Schlüsselwörter). Die Landingpage erlaubt zusätzlich Google Tag Manager und Cloudflare Turnstile, die Dokumentation Google Tag Manager.

Compose-Standard der Billing Console: `CSP_CONNECT_SRC_EXTRA=http://host.docker.internal:3200`.

### Server der Billing Console

| Variable         | Beschreibung                                                                | Standard                |
| ---------------- | --------------------------------------------------------------------------- | ----------------------- |
| `PORT`           | HTTP-Port                                                                   | `4202` (Console-Image)  |
| `HOST`           | Bind-Adresse (das Console-Image setzt `0.0.0.0`)                            | `127.0.0.1`             |
| `DEFAULT_LOCALE` | Standardsprache                                                             | `en`                    |
| `API_URL`        | API-URL zur Build-Zeit                                                      | Siehe App-Konfiguration |
| `WEBSOCKET_URL`  | Socket.IO-URL zur Build-Zeit (z. B. `http://localhost:3200/socket/billing`) | Siehe App-Konfiguration |

Das JSON der Laufzeit-`/config` kann `billing.urls.websocket` als String oder als Objekt `{ default, projects }` enthalten (z. B. `projects: http://localhost:3200/socket/projects`). Fehlt `projects`, leitet die Billing Console den Wert über `resolveApiWebsocketUrl` aus der primären WebSocket-URL ab.

### Server der Dokumentation

| Variable         | Beschreibung    | Standard          |
| ---------------- | --------------- | ----------------- |
| `PORT`           | HTTP-Port       | `4201`            |
| `HOST`           | Bind-Adresse    | `0.0.0.0`         |
| `DEFAULT_LOCALE` | Standardsprache | `en`              |
| `CSP_ENFORCE`    | CSP erzwingen   | `true` in Compose |

## Valkey (oder Redis) und BullMQ (Hintergrund-Jobs)

Die mitgelieferten Compose-Stacks betreiben **[Valkey](https://valkey.io)**, den quelloffenen, Redis-kompatiblen In-Memory-Speicher. Valkey und Redis (7.2+) sind hier austauschbar. Konfigurieren Sie die Verbindung mit den Variablen `VALKEY_*` oder den älteren Namen `REDIS_*`. Sind beide gesetzt, hat die Familie Vorrang, die zu `CACHE_CLIENT` passt (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`); die andere dient als Fallback.

Wird **nur vom Backend Billing Manager** verwendet. Siehe **[Hintergrund-Jobs](./background-jobs.md)**.

| Variable                           | Beschreibung                                                                                                                 | Standard                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `VALKEY_HOST`                      | Host von Valkey                                                                                                              | `localhost` (Compose: `valkey`)                                                  |
| `VALKEY_PORT`                      | Port von Valkey im Container bzw. Netzwerk                                                                                   | `6379`                                                                           |
| `VALKEY_HOST_PORT`                 | Von Compose veröffentlichter Host-Port                                                                                       | `6380`                                                                           |
| `VALKEY_PASSWORD`                  | Optionales Passwort                                                                                                          | leer                                                                             |
| `VALKEY_DB`                        | DB-Index von Valkey                                                                                                          | `0`                                                                              |
| `VALKEY_KEY_PREFIX`                | Schlüsselpräfix                                                                                                              | `decabill-billing`                                                               |
| `CACHE_CLIENT`                     | Client-Bibliothek für alle Valkey-Verbindungen (BullMQ-Queues, Caches, Update-Status): `glide` (Valkey GLIDE) oder `ioredis` | `glide`                                                                          |
| `QUEUE_ROLE`                       | `api`, `scheduler`, `worker` oder `all`                                                                                      | lokal `all`; im API-Container `api`                                              |
| `QUEUE_WORKER_CONCURRENCY`         | Gleichzeitige Jobs einer Queue ohne eigenen Wert                                                                             | `5`                                                                              |
| `QUEUE_WORKER_CONCURRENCY_<QUEUE>` | Gleichzeitige Jobs einer Queue, siehe [Queues](./background-jobs.md#queues)                                                  | siehe Tabelle der Queues                                                         |
| `QUEUE_WORKER_QUEUES`              | Queues, die dieser Worker bedient, durch Kommas getrennt                                                                     | leer (alle)                                                                      |
| `QUEUE_HISTORY_CLEANUP_INTERVAL`   | Wie oft beendete Jobs nach Ablauf ihrer Zeit gelöscht werden                                                                 | `1h`                                                                             |
| `DB_POOL_SIZE`                     | Datenbankverbindungen je Prozess                                                                                             | `20`                                                                             |
| `QUEUE_BULL_BOARD_ENABLED`         | Bull Board in API / `all` aktivieren                                                                                         | `false`                                                                          |
| `QUEUE_BULL_BOARD_PATH`            | Pfad von Bull Board                                                                                                          | `/admin/queues`                                                                  |
| `QUEUE_BULL_BOARD_USERNAME`        | Benutzer für HTTP Basic in Bull Board                                                                                        | `admin` in Entwicklung / Test; sonst erforderlich, wenn Bull Board aktiviert ist |
| `QUEUE_BULL_BOARD_PASSWORD`        | Passwort für HTTP Basic in Bull Board                                                                                        | leer; erforderlich, wenn Bull Board aktiviert ist                                |

## OpenSearch (Suchindizes)

Wird vom **Backend Billing Manager** für die Suche in Listen und die Suche während der Eingabe verwendet. Siehe **[Suchindizes](../features/search-indexes.md)** und **[Systemanforderungen](./system-requirements.md)**.

| Variable                  | Beschreibung                                                           | Standard                                                    |
| ------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| `OPENSEARCH_ENABLED`      | Auf `false` setzen, um Indizierung und Suche zu deaktivieren           | `true`                                                      |
| `OPENSEARCH_HOST`         | Host von OpenSearch                                                    | `localhost` (Compose: `opensearch`)                         |
| `OPENSEARCH_PORT`         | Port von OpenSearch                                                    | `9200` (in Compose oft auf Host-Port `9201` veröffentlicht) |
| `OPENSEARCH_NODE`         | Vollständige Node-URL (überschreibt Host und Port, wenn gesetzt)       | `http://opensearch:9200` in Compose                         |
| `OPENSEARCH_USERNAME`     | Optionaler Benutzer für Basic-Authentifizierung                        | leer                                                        |
| `OPENSEARCH_PASSWORD`     | Optionales Passwort für Basic-Authentifizierung                        | leer                                                        |
| `OPENSEARCH_INDEX_PREFIX` | Präfix der Indexnamen                                                  | `decabill`                                                  |
| `OPENSEARCH_HOST_PORT`    | Von Compose veröffentlichter Host-Port                                 | `9201`                                                      |
| `SEARCH_REINDEX_INTERVAL` | Intervall des Koordinators für die regelmäßige Neuindizierung (`15m`…) | `15m`                                                       |

In der Produktion darf OpenSearch nicht öffentlich erreichbar sein; verwenden Sie private Netzwerke, TLS und Zugangsdaten aus Secrets. Bereitgestellte `decabill-billing`-Stacks halten OpenSearch ausschließlich im Compose-Netzwerk (keine Veröffentlichung über `OPENSEARCH_HOST_PORT`).

Die Compose-Datei für die lokale Entwicklung bindet die veröffentlichten Ports von Valkey, OpenSearch und MailHog (`VALKEY_HOST_PORT`, `OPENSEARCH_HOST_PORT`, `SMTP_HOST_PORT`, `MAILHOG_HOST_PORT`) an `127.0.0.1`, sodass sie nur vom Entwicklerrechner und nicht aus dem LAN erreichbar sind. Container im Compose-Netzwerk verwenden weiterhin die Dienstnamen (`valkey`, `opensearch`, `mailhog`).

## OpenTelemetry

Gilt für den **Backend Billing Manager**. Siehe [OpenTelemetry](../features/opentelemetry.md).

| Variable                              | Beschreibung                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `OTEL_ENABLED`                        | Muss genau `true` sein, um die Funktion zu aktivieren (Standard: deaktiviert)                           |
| `OTEL_USERNAME` / `OTEL_PASSWORD`     | HTTP-Basic-Zugangsdaten für den Scrape-Endpunkt der Metriken (beide erforderlich, wenn aktiviert)       |
| `OTEL_METRICS_PATH`                   | Prometheus-Pfad im HTTP-Stamm, außerhalb von `/api` (Standard `/otel/metrics`)                          |
| `OTEL_SERVICE_NAME`                   | Name der Service-Ressource (Standard `decabill-billing-manager`)                                        |
| `OTEL_EXPORTER_OTLP_ENDPOINT`         | Optionaler OTLP-HTTP-Endpunkt für den Push von Traces, Logs und Metriken (`/v1/metrics` wird angehängt) |
| `OTEL_METRIC_EXPORT_INTERVAL`         | Intervall für den Push der OTLP-Metriken in Millisekunden (Standard `60000`)                            |
| `OTEL_ACTION_CENTER_INTERVAL_SECONDS` | Abfrageintervall der Gauges für die Aufgabenzentrale (Standard `300`)                                   |

## Standardwerte je Umgebung

### Entwicklung

- `NODE_ENV=development` (muss ausdrücklich gesetzt werden: Ein nicht gesetztes `NODE_ENV` erhält die unten aufgeführten Standardwerte der Produktion)
- `CORS_ORIGIN` nicht gesetzt: lokale Entwicklungsserver und Loopback-Origins sind mit Credentials erlaubt
- `RATE_LIMIT_ENABLED=false`
- `QUEUE_ROLE=all` für lokale Läufe in einem einzigen Prozess

### Produktion

- `NODE_ENV=production` (gilt auch, wenn `NODE_ENV` nicht gesetzt ist oder einen anderen Wert hat)
- `CORS_ORIGIN` **erforderlich** `RATE_LIMIT_ENABLED=true`
- `ENCRYPTION_KEY` für verschlüsselte Felder **erforderlich**
- Starker `STATIC_API_KEY` oder Authentifizierung per oidc / saml / users
- `QUEUE_BULL_BOARD_USERNAME` und `QUEUE_BULL_BOARD_PASSWORD` **erforderlich**, wenn Bull Board aktiviert ist (sonst schlägt der Start fehl)
- `CONFIG_ALLOWED_HOSTS`, wenn `CONFIG` in den Frontends gesetzt ist

## Weiterführende Dokumentation

- **[Lokale Entwicklung](./local-development.md)** Lokale Einrichtung
- **[Docker-Bereitstellung](./docker-deployment.md)** Bereitstellung in Containern
- **[Produktions-Checkliste](./production-checklist.md)** Produktive Bereitstellung
- **[Hintergrund-Jobs](./background-jobs.md)** BullMQ-Rollen und Koordinatoren
- **[Akzeptierte Risiken](../security/accepted-risks.md)** DR-001, DR-002, DR-003, DR-004

---

_Details zu einzelnen Funktionen finden Sie unter [Funktionen](../features/README.md)._
