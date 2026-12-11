<!-- nav: Öffentlicher Widerruf -->

# Öffentlicher gesetzlicher Widerruf

Üben Sie den gesetzlichen Widerruf ohne Anmeldung aus, für ein Abonnement oder eine Artikelbestellung. Kunden bestätigen ihre Identität per E-Mail und den Widerruf selbst, und der Billing Manager durchläuft dieselbe Pipeline wie `POST /subscriptions/{id}/withdraw` (Abonnements) bzw. `POST /article-orders/{id}/withdraw` (Artikelbestellungen, bis die Abwicklung begonnen hat).

## Übersicht

Der öffentliche Ablauf steht in der Billing Console unter **`/withdrawal`** bereit (ohne Authentifizierung). Er gleicht das Abonnement mit dem **Rechnungsprofil** ab (nicht mit der Anmelde-E-Mail), prüft Bestell- und Empfangsdatum, sendet einen 6-stelligen Bestätigungscode an die E-Mail-Adresse des Profils und führt den Widerruf nach OTP-Prüfung und rechtlicher Bestätigung aus.

Angemeldete Kunden verwenden in der Konsole die Aktion **Widerrufen** des Abonnements oder der Artikelbestellung. Regeln zur Berechtigung und zur Erstattung finden Sie unter [Abonnements: Gesetzlicher Widerruf](./subscriptions.md#gesetzlicher-widerruf).

## Ablauf

```mermaid
sequenceDiagram
    participant User as Benutzer
    participant FE as Billing Console /withdrawal
    participant API as Public Withdrawal API
    participant DB as billing_public_withdrawal_requests
    participant Mail as EmailService
    participant Sub as SubscriptionService

    User->>FE: Abonnement + Profil + Daten absenden
    FE->>API: POST /public/withdrawal/request
    API->>API: Profil + orderedOn + receivedOn abgleichen
    alt Aktive offene Sitzung
        API-->>FE: requestId, resumed=true, resumeStep
    else Neue oder abgelaufene Sitzung
        API->>DB: GCM-verschlüsselten Code + expires_at speichern
        API->>Mail: Code an profile.email senden
        API-->>FE: requestId, resumed=false, resumeStep=code
    end
    User->>FE: 6-stelligen OTP eingeben
    FE->>API: POST /public/withdrawal/verify-code
    API->>DB: code_verified_at + Hash des neuen Bestätigungstokens setzen
    API-->>FE: confirmationToken
    User->>FE: Checkbox zur rechtlichen Bestätigung
    FE->>API: POST /public/withdrawal/confirm (requestId + confirmationToken)
    API->>Sub: executeWithdrawal(subscriptionId)
    API->>DB: confirmed_at setzen
```

## Sitzung fortsetzen

Wer **dieselbe** Abonnementnummer, denselben Kundennamen, dieselbe E-Mail-Adresse, das optionale Unternehmen, das Bestelldatum und (falls zutreffend) das Empfangsdatum erneut absendet, setzt eine nicht abgelaufene offene Anfrage fort:

| Bestehende Sitzung                            | Verhalten                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Keine                                         | Anfrage anlegen, E-Mail senden, weiter zu `code`                                                 |
| Offen, nicht abgelaufen, Code nicht bestätigt | Fortsetzen bei `code`, keine neue E-Mail                                                         |
| Offen, nicht abgelaufen, Code bestätigt       | Fortsetzen bei `code`: Der Code wird erneut benötigt (er stellt ein neues Bestätigungstoken aus) |
| Abgelaufen oder bereits bestätigt             | Alten Datensatz ungültig machen, neue Anfrage anlegen, neue E-Mail senden                        |

Standardgültigkeit der Bestätigung: **`PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS`** (48 Stunden).

## Abgleichsregeln

### Rechnungsprofil

- Die Abonnementnummer muss existieren (`SUB-######`)
- Kundenname, E-Mail-Adresse und optionales Unternehmen müssen mit dem verknüpften [Kundenprofil](./customer-profiles.md) übereinstimmen (normalisierter Vergleich)
- Schlägt der Abgleich fehl, erscheint eine allgemeine Meldung: _"We could not find a subscription matching the details provided."_

### Artikelbestellungen

Das Formular hat eine ausdrückliche Typauswahl: **Abonnement** oder **Waren** (`targetType: article_order`).

- Die Bestellnummer muss existieren (`ORD-YYYY-NNNNN`); Kundenname, E-Mail-Adresse und optionales Unternehmen müssen mit dem Kundenprofil des Bestellinhabers übereinstimmen
- **`orderedOn`** (erforderlich): das Kalenderdatum von `createdAt` der Bestellung (UTC); `receivedOn` wird nicht verwendet (Waren werden vor der Abwicklung nicht empfangen)
- Schlägt der Abgleich fehl, erscheint eine allgemeine Meldung: _"We could not find an order matching the details provided."_
- Der Widerruf ist möglich, bis die Abwicklung begonnen hat (siehe [Shop und Bestellungen](./shop-and-orders.md#gesetzlicher-widerruf)). Wird eine Anfrage zu einer Bestellung bestätigt, deren Abwicklung inzwischen begonnen hat, lautet die Antwort _"Withdrawal is not possible for this order anymore: its fulfilment has started or it is closed."_

### Datumsangaben

- **`orderedOn`** (erforderlich): muss mit dem Kalenderdatum von `createdAt` des Abonnements übereinstimmen (UTC)
- **`receivedOn`** (optional): nur erforderlich, wenn mindestens ein aktives Element bereitgestellt wurde; muss mit dem Kalenderdatum des frühesten `provisionedAt` eines aktiven Elements übereinstimmen (UTC)

## Öffentliche API

Alle Endpoints sind `@Public()` und werden durch den globalen Throttler begrenzt.

| Methode | Pfad                             | Beschreibung                                                   |
| ------- | -------------------------------- | -------------------------------------------------------------- |
| GET     | `/public/withdrawal/addressee`   | Rechtsträger des Verkäufers aus `BILLING_ISSUER_*` zur Anzeige |
| POST    | `/public/withdrawal/request`     | Angaben abgleichen, Sitzung anlegen oder fortsetzen            |
| POST    | `/public/withdrawal/verify-code` | OTP prüfen und `code_verified_at` setzen                       |
| POST    | `/public/withdrawal/confirm`     | Bestätigung verlangen; `executeWithdrawal` aufrufen            |

OpenAPI-Operation-IDs: `getPublicWithdrawalAddressee`, `requestPublicWithdrawal`, `verifyPublicWithdrawalCode`, `confirmPublicWithdrawal`.

## Sicherheit

- Validierung ausschließlich serverseitig (class-validator-DTOs)
- Bestätigungscodes werden mit GCM verschlüsselt gespeichert (`ENCRYPTION_KEY`) und nie in API-Antworten oder Logs ausgegeben
- Höchstens 5 falsche Codes pro Anfrage: Der fünfte macht die Anfrage ungültig (eine neue Anfrage sendet einen neuen Code)
- Eine erfolgreiche Codeprüfung liefert ein zufälliges Einmal-`confirmationToken` (gespeichert wird nur sein SHA-256-Hash, eine neue Prüfung ersetzt es). `confirm` verlangt dieses Token, sodass eine Anfrage-ID allein (z. B. aus einer Fortsetzung) nie einen Widerruf bestätigen kann
- Beim Fortsetzen wird der Code-Schritt nie übersprungen
- Eigenes Rate Limit für `/public/withdrawal/*`: 10 Requests pro Minute und Client (strenger als der App-Standard)
- E-Mails gehen nur an die E-Mail-Adresse des Rechnungsprofils
- Mandantenbezug bei allen Datenbankabfragen
- Allgemeine Meldungen bei fehlgeschlagenem Profil- oder Datumsabgleich; konkrete, aber unbedenkliche Meldungen bei ungültigen oder abgelaufenen Codes und bei Sperren durch die Widerrufsrichtlinie

## Konfiguration

| Variable                                   | Beschreibung                                                                                               | Standard     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------ |
| `PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS` | Stunden, bis eine offene Anfrage abläuft                                                                   | `48`         |
| `BILLING_ISSUER_*`                         | Rechtsträger, der als Widerrufsempfänger und auf Rechnungen angezeigt wird                                 | -            |
| `ENCRYPTION_KEY`                           | Verschlüsselt gespeicherte Bestätigungscodes                                                               | erforderlich |
| `SMTP_*` / `EMAIL_FROM`                    | Ausgehende Bestätigungs-E-Mail (in der Queue; siehe [E-Mail-Benachrichtigungen](./email-notifications.md)) | -            |
| `EMAIL_COMPANY_*` / `BILLING_ISSUER_*`     | Optionaler Marken-Header/-Footer in der Bestätigungs-E-Mail                                                | -            |

Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md).

## Frontend

- Route: `/withdrawal` mit `loginGuard` (anonym erlaubt; angemeldete Benutzer werden wie beim Login umgeleitet)
- NgRx-Slice: `publicWithdrawal` in `data-access-billing-console`
- Die Oberfläche entspricht dem Layout der Identity-Anmeldung (zweispaltig, Bootstrap-Alerts, `IdentityOtpInputComponent`)
- Empfängerkarte: „Ihr Widerruf ist gerichtet an“ aus `GET /public/withdrawal/addressee`

## Weiterführende Dokumentation

- [Abonnements (Gesetzlicher Widerruf)](./subscriptions.md#gesetzlicher-widerruf) Authentifizierter Widerrufsweg und Richtlinie
- [Shop und Bestellungen (Gesetzlicher Widerruf)](./shop-and-orders.md#gesetzlicher-widerruf) Artikelbestellungen, Stichtag und Erstattungen
- [Kundenprofile](./customer-profiles.md) Profildaten in Widerrufsmitteilungen
- [Authentifizierung](./authentication.md) Öffentliche und authentifizierte Zugriffsarten
