<!-- nav: Authentifizierung -->

# Authentifizierung

Authentifizierungssystem mit mehreren Authentifizierungsmethoden und konfigurierbarer Benutzerregistrierung.

## Übersicht

Agenstra unterstützt fünf Authentifizierungsmethoden:

- **Authentifizierung per API-Schlüssel** Statischer API-Schlüssel für eine einfache Authentifizierung
- **mTLS-Authentifizierung** Client-Zertifikate einer CA, die Sie selbst kontrollieren; voller Zugriff wie mit dem API-Schlüssel
- **OIDC-Authentifizierung** Beliebiger OpenID-Connect-Provider (z. B. Keycloak)
- **SAML-Authentifizierung** SAML-2.0-Single-Sign-On (nur Controller)
- **Authentifizierung mit Benutzerkonten** Integrierte Benutzerregistrierung mit JWT

Jede Methode hat eigene Einsatzzwecke und lässt sich über Umgebungsvariablen konfigurieren.

## Authentifizierungsmethoden

### Authentifizierung per API-Schlüssel

Einfache Authentifizierung mit einem statischen API-Schlüssel. Geeignet für die Entwicklung und für Bereitstellungen mit einem einzigen Benutzer.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=api-key
STATIC_API_KEY=your-secure-api-key-here
```

**Merkmale**:

- Alle Anfragen erfordern den Header `Authorization: Bearer <key>` oder `Authorization: ApiKey <key>`
- Die Authentifizierung per API-Schlüssel gewährt immer Administratorrechte
- Keine Benutzerverwaltung erforderlich
- Einfache Einrichtung für Entwicklungsumgebungen

### mTLS-Authentifizierung (Client-Zertifikat)

Wie die Authentifizierung per API-Schlüssel, nur ist der Nachweis statt eines gemeinsamen Secrets ein X.509-Client-Zertifikat, das eine von Ihnen kontrollierte CA ausgestellt hat. Ein vertrauenswürdiges Zertifikat gewährt **vollen Administratorzugriff auf alle Endpunkte und WebSockets**, genau wie `STATIC_API_KEY`: Es gibt keine Benutzerkonten, Rollen, persönlichen Zugriffstoken oder Apps. Verwenden Sie diese Methode, wenn Zertifikate ohnehin Ihr bevorzugter Nachweis sind (PKI, Smartcards, kurzlebige CI-Zertifikate) oder wenn ein abgeflossenes Bearer-Secret ein inakzeptables Risiko darstellt.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=mtls
# PEM bundle of the CA(s) that issue API client certificates (inline with \n escapes, or a file)
MTLS_CA_CERT_FILE=/run/secrets/api-client-ca.pem
# Optional: native TLS listener that requests client certificates (see "Presenting the certificate")
MTLS_SERVER_CERT_FILE=/run/secrets/server.crt
MTLS_SERVER_KEY_FILE=/run/secrets/server.key
```

| Variable                                            | Erforderlich | Beschreibung                                                                                                                                                                             |
| --------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MTLS_CA_CERT` / `MTLS_CA_CERT_FILE`                | ja           | Bundle der vertrauenswürdigen Client-CAs (PEM). Ein selbstsigniertes Client-Zertifikat ohne CA-Flag kann aufgeführt werden, um genau dieses Zertifikat festzulegen.                      |
| `MTLS_ALLOWED_FINGERPRINTS`                         | nein         | Kommagetrennte SHA-256-Fingerprints (hexadezimal, Doppelpunkte optional). Ist diese Variable oder `MTLS_ALLOWED_SUBJECTS` gesetzt, muss ein Zertifikat zu einer der Listen passen        |
| `MTLS_ALLOWED_SUBJECTS`                             | nein         | Kommagetrennte Common Names (`CN`) des Subjects                                                                                                                                          |
| `MTLS_REVOKED_FINGERPRINTS`                         | nein         | Kommagetrennte SHA-256-Fingerprints, die immer abgelehnt werden (Sperrung ohne CRL)                                                                                                      |
| `MTLS_ASSERTION_MAX_LIFETIME`                       | nein         | Maximale Lebensdauer einer Zertifikats-Assertion in Sekunden (Standard `300`, maximal `3600`)                                                                                            |
| `MTLS_ASSERTION_AUDIENCE`                           | Produktion   | Erforderliches `aud` von Zertifikats-Assertions (der öffentliche Origin der API). Pflicht, wenn `NODE_ENV` nicht gesetzt oder `production` ist                                           |
| `MTLS_ASSERTION_SINGLE_USE`                         | nein         | `true`: Jede Assertion-`jti` wird nur einmal akzeptiert (Replay-Cache im Prozess). Für die Browser-Konsolen nicht setzen, da sie eine Assertion während ihrer Gültigkeit wiederverwenden |
| `MTLS_SERVER_CERT[_FILE]`, `MTLS_SERVER_KEY[_FILE]` | nein         | HTTPS bereitstellen und im TLS-Handshake Client-Zertifikate anfordern. Nicht gesetzt: einfaches HTTP (TLS wird von einem Reverse Proxy terminiert)                                       |

Die API startet nicht, wenn `MTLS_CA_CERT` fehlt oder ungültig ist. `mtls` wird nie automatisch abgeleitet, sondern muss ausdrücklich ausgewählt werden.

**Anforderungen an Zertifikate** (geprüft für beide Wege, ein Zertifikat vorzulegen):

- aktuell gültig (`notBefore` / `notAfter`), kein CA-Zertifikat, Kette über gültige CA-Zwischenzertifikate bis zu einer vertrauenswürdigen CA (Signaturen geprüft; höchstens 5 Zertifikate)
- Extended Key Usage `clientAuth`, wenn das Zertifikat die Extended Key Usage einschränkt
- RSA ≥ 2048 Bit, ECDSA P-256 / P-384 / P-521 oder Ed25519
- nicht in `MTLS_REVOKED_FINGERPRINTS` aufgeführt und passend zu den Erlaubnislisten, sofern konfiguriert

**Zertifikat vorlegen**: Die API akzeptiert beide der folgenden Wege; beide belegen den Besitz des privaten Schlüssels.

1. **TLS-Handshake (natives mTLS)**: Sind `MTLS_SERVER_CERT` / `MTLS_SERVER_KEY` gesetzt, stellt die API HTTPS bereit und fordert ein Client-Zertifikat an. Unbekannte oder fehlende Zertifikate brechen den Handshake nicht ab (Health-Checks und Assertion-Clients müssen sich weiterhin verbinden können); jede geschützte Route lehnt die Anfrage dann ab. Am besten geeignet für CLIs und Services, die die API direkt erreichen:

   ```bash
   curl --cacert server-ca.pem --cert client.pem --key client.key https://api.example.com/api/clients
   ```

2. **Zertifikats-Assertion** (`Authorization: Certificate <assertion>`): ein kurzlebiges JWS, das mit dem privaten Schlüssel des Zertifikats signiert ist und die Zertifikatskette (`x5c`) enthält. Verwenden Sie diesen Weg, wenn TLS von einem Reverse Proxy terminiert wird, oder aus Browsern (die Konsolen machen das automatisch). Format:
   - Header `{ "alg": "ES256" | "ES384" | "ES512" | "RS256" | "EdDSA", "typ": "cert-assertion+jwt", "x5c": ["<leaf DER, base64>", "<intermediate>", …] }`; `alg` muss zum Schlüssel des Zertifikats passen
   - Payload `{ "iat", "exp", "jti", "aud"? }` mit `exp - iat ≤ MTLS_ASSERTION_MAX_LIFETIME` (30 s Uhrenabweichung toleriert)

   Node-Clients können die gemeinsame Hilfsfunktion verwenden:

   ```ts
   import { createMtlsAssertion } from '@forepath/identity/backend';

   const assertion = createMtlsAssertion({ certificateChain: certificatePem, privateKey: privateKeyPem, lifetimeSeconds: 120 });
   await fetch(`${apiUrl}/clients`, { headers: { Authorization: `Certificate ${assertion}` } });
   ```

**Anmeldung in der Konsole**: Mit `authentication: { type: 'mtls' }` in der Laufzeitkonfiguration der Konsole fragt die Anmeldeseite statt eines API-Schlüssels nach einer **Zertifikatsdatei**: einer PEM-Datei mit dem Client-Zertifikat (und Zwischenzertifikaten) sowie dem privaten PKCS#8-Schlüssel in derselben Datei oder in einer zweiten, optionalen Datei. Die Konsole importiert den Schlüssel als **nicht exportierbaren** WebCrypto-Schlüssel in IndexedDB (Skripte können damit signieren, ihn aber nie auslesen) und signiert dann etwa alle 90 Sekunden eine neue Assertion (Lebensdauer 120 s, `assertionLifetimeSeconds` / `audience` konfigurierbar). HTTP-Anfragen und Socket.IO-Handshakes übertragen sie wie jeden anderen Nachweis. Abmeldung, ein abgelaufenes Zertifikat oder ein 401 entfernen den gespeicherten Schlüssel. Verschlüsselte Schlüssel und PKCS#12-Dateien werden nicht direkt gelesen; wandeln Sie sie zuerst um:

```bash
openssl pkcs12 -in client.p12 -nodes -out client.pem          # PKCS#12 → PEM (certificate + key)
openssl pkcs8 -topk8 -nocrypt -in client.key -out client.pk8   # PKCS#1 / SEC1 / encrypted → PKCS#8
```

**Client-Zertifikate ausstellen** (Beispiel mit einer eigenen CA):

```bash
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 3650 \
  -subj "/CN=API Client CA" -keyout ca.key -out ca.pem \
  -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign
openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj "/CN=ci-runner" -keyout client.key -out client.csr
openssl x509 -req -in client.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -out client.pem \
  -extfile <(printf "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth")
```

**WebSockets**: Jeder Socket.IO-Namespace akzeptiert dieselben Nachweise wie HTTP (TLS-Client-Zertifikat der Handshake-Verbindung oder `Certificate <assertion>` im Header `Authorization` / in `auth.Authorization`) und gewährt denselben vollen Zugriff wie der API-Schlüssel. Wie bei Sockets mit API-Schlüssel und interaktiven Sockets wird das Zertifikat beim Handshake geprüft; bei einem Reconnect wird eine neue Assertion vorgelegt.

#### Controller → Agent Manager über mTLS

Auch Agent Manager können mit `AUTHENTICATION_METHOD=mtls` laufen. Der Controller authentifiziert sich dann mit einem **Client-Zertifikat pro Client**:

1. Stellen Sie für den Controller ein Client-Zertifikat von einer CA aus, der der Manager vertraut (siehe _Client-Zertifikate ausstellen_ oben), und konfigurieren Sie den Manager mit `AUTHENTICATION_METHOD=mtls` und `MTLS_CA_CERT[_FILE]` (optional `MTLS_ALLOWED_FINGERPRINTS`, um genau das Zertifikat des Controllers festzulegen, sowie `MTLS_SERVER_CERT` / `MTLS_SERVER_KEY` für einen nativen TLS-Listener).
2. Legen Sie in der Konsole den Client mit dem Authentifizierungstyp **mTLS (Client-Zertifikat)** an (oder bearbeiten Sie ihn) und wählen Sie das Zertifikat (PEM, Leaf zuerst) und seinen unverschlüsselten privaten Schlüssel (PEM). Über die API: `authenticationType: "mtls"`, `mtlsCertificate`, `mtlsPrivateKey`.

Der Controller prüft das Paar (passender Schlüssel, akzeptierter Schlüsseltyp, nicht abgelaufen), speichert den Schlüssel mit AES-256-GCM verschlüsselt (`ENCRYPTION_KEY`) und gibt ihn nie zurück (Antworten enthalten nur Fingerprint, CN und Ablaufdatum des Zertifikats). Jede per Proxy weitergeleitete HTTP-Anfrage und jeder WebSocket-(Re-)Connect zum Manager trägt eine **neue** Zertifikats-Assertion (`Authorization: Certificate …`, Lebensdauer 60 s), deren `aud` der Origin des Manager-Endpunkts ist. Ein Manager kann Assertions daher mit `MTLS_ASSERTION_AUDIENCE=<its external origin>` an sich selbst binden. Zum Rotieren laden Sie ein neues Zertifikat zusammen mit einem neuen Schlüssel hoch; wechselt der Client zu einem anderen Authentifizierungstyp, werden beide gelöscht. Bereitgestellte Server verwenden weiterhin API-Schlüssel oder OIDC (ein mTLS-Manager benötigt eine CA des Betreibers).

**Sicherheitshinweise**:

- Verwenden Sie eine CA **ausschließlich für API-Clients**: Jedes Zertifikat, das sie ausstellt, ist ein Administrator. Schränken Sie gemeinsam genutzte CAs mit `MTLS_ALLOWED_FINGERPRINTS` / `MTLS_ALLOWED_SUBJECTS` ein.
- Sperrinformationen werden nicht abgerufen (keine CRL / kein OCSP): Bevorzugen Sie kurzlebige Zertifikate und führen Sie kompromittierte in `MTLS_REVOKED_FINGERPRINTS` auf.
- Geben Sie einem Reverse Proxy nie ein Upstream-Client-Zertifikat, das von der vertrauenswürdigen CA ausgestellt wurde: Mit dem nativen Listener würde sonst jede über diese Verbindung weitergeleitete Anfrage als der Proxy authentifiziert.
- Eine Zertifikats-Assertion ist für ihre kurze Lebensdauer (≤ `MTLS_ASSERTION_MAX_LIFETIME`) ein Bearer-Nachweis; setzen Sie `MTLS_ASSERTION_AUDIENCE`, wenn mehrere APIs derselben CA vertrauen. Anders als ein statischer API-Schlüssel läuft sie von selbst ab, und der private Schlüssel verlässt nie den Client.
- Ablehnungen werden mit `401 Missing client certificate` / `401 Invalid client certificate` beantwortet; der Grund (abgelaufen, nicht vertrauenswürdig, gesperrt, …) wird nur protokolliert.

### OIDC-Authentifizierung

Provider-unabhängiges OpenID Connect (jeder konforme IdP, z. B. Keycloak, Entra ID, Okta, Auth0, Authentik). Die API fungiert als OAuth-2.0-Resource-Server und prüft Access-Tokens; die Agent Console meldet sich mit Authorization Code + PKCE an.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=oidc
OIDC_ISSUER=https://idp.example.com/realms/agenstra
OIDC_CLIENT_ID=api-client            # confidential client of the API (introspection)
OIDC_CLIENT_SECRET=your-client-secret
OIDC_TOKEN_VALIDATION=ONLINE         # ONLINE (default): signature + RFC 7662 introspection; OFFLINE: JWKS only
OIDC_AUDIENCE=                       # optional, comma-separated; token `aud` must contain one
OIDC_AUTHORIZED_PARTIES=             # comma-separated `azp` allowlist (client ids); this or OIDC_AUDIENCE required in production
JWT_SECRET=your-jwt-secret-key       # signs PAT / app access JWTs
```

| Variable                           | Standard                                    | Zweck                                                                                                               |
| ---------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `OIDC_ISSUER`                      | erforderlich                                | Exaktes `iss`; Discovery unter `<issuer>/.well-known/openid-configuration`                                          |
| `OIDC_CLIENT_ID` / `_SECRET`       | erforderlich für `ONLINE`                   | Client-Zugangsdaten für die Token-Introspection                                                                     |
| `OIDC_TOKEN_VALIDATION`            | `ONLINE`                                    | `ONLINE` verlangt zusätzlich `active: true` am Introspection-Endpunkt                                               |
| `OIDC_AUDIENCE`                    | nicht gesetzt                               | Akzeptierte Tokens auf diese API beschränken (empfohlen, sofern der IdP es unterstützt)                             |
| `OIDC_AUTHORIZED_PARTIES`          | nicht gesetzt                               | Akzeptierte Tokens auf diese `azp`-Client-IDs beschränken                                                           |
| `OIDC_DISCOVERY_URL`               | `<issuer>/.well-known/openid-configuration` | Überschreiben, wenn die API den IdP unter einer anderen URL erreicht (der Issuer muss trotzdem übereinstimmen)      |
| `OIDC_ALLOWED_ALGORITHMS`          | RS/PS/ES 256–512                            | Nur asymmetrische Algorithmen; `HS*` und `none` werden immer abgelehnt                                              |
| `OIDC_EMAIL_CLAIM`                 | `email`                                     | Claim, der als E-Mail-Adresse des lokalen Kontos dient                                                              |
| `OIDC_CLOCK_TOLERANCE_SECONDS`     | `0`                                         | Zulässige Uhrenabweichung (maximal 300)                                                                             |
| `OIDC_ALLOW_INSECURE_HTTP`         | `false`                                     | In Produktion werden nur HTTPS-URLs des Providers (Issuer, JWKS, Endpunkte) akzeptiert, außer bei `true`            |
| `OIDC_ALLOW_UNRESTRICTED_AUDIENCE` | `false`                                     | In Produktion ist `OIDC_AUDIENCE` oder `OIDC_AUTHORIZED_PARTIES` erforderlich, außer bei `true`                     |
| `OIDC_TRUST_EMAIL`                 | `false`                                     | E-Mail-Adressen ohne Claim `email_verified` als verifiziert behandeln (nur, wenn der IdP die Adressen kontrolliert) |

Laufzeitkonfiguration der Agent Console (öffentlicher SPA-Client, Authorization Code + PKCE):

```json
{ "authentication": { "config": { "type": "oidc", "issuer": "https://idp.example.com/realms/agenstra", "clientId": "console", "scope": "openid profile email" } } }
```

`postLogoutRedirectUri` ist optional.

**Merkmale**:

- Tokens werden lokal geprüft (JWKS-Signatur, exakter Issuer, Ablauf, optional Audience / `azp`); Tokens mit einem `typ`-Claim ungleich `Bearer` (ID- / Refresh-Tokens) werden abgelehnt
- OIDC-Identitäten werden der lokalen Tabelle `users` zugeordnet (`external_provider = oidc`, `external_subject = sub`)
- Der erste Benutzer pro Mandant erhält die Admin-Rolle; **Rollen stammen immer vom lokalen Benutzer**, Rollen-Claims des IdP werden nicht verwendet
- Ein bestehendes lokales Konto wird nur dann über die E-Mail-Adresse verknüpft, wenn die Adresse vertrauenswürdig ist (`email_verified: true` oder gar kein Claim und `OIDC_TRUST_EMAIL=true` / `SAML_TRUST_EMAIL=true`; setzen Sie das nur, wenn der IdP die Adressen kontrolliert) und das Konto noch mit keiner anderen Identität verknüpft ist. Nicht vertrauenswürdige E-Mail-Adressen werden weder verknüpft noch gespeichert: Das Konto erhält einen nicht zustellbaren Platzhalter `…@external.invalid`, sodass niemand eine Adresse für sich beanspruchen kann (z. B. um per E-Mail-Adresse zu einem Workspace hinzugefügt zu werden).
- In Produktion ist `OIDC_AUDIENCE` oder `OIDC_AUTHORIZED_PARTIES` erforderlich (andernfalls schlägt der Start fehl; mit `OIDC_ALLOW_UNRESTRICTED_AUDIENCE=true` lässt sich das abschalten), und Provider-URLs müssen HTTPS verwenden (abschaltbar mit `OIDC_ALLOW_INSECURE_HTTP=true`). ID-Tokens werden als Bearer-Tokens abgelehnt (`typ`, `at_hash` / `c_hash`).
- Bereitgestellte OIDC-Konsolen benötigen einen eigenen öffentlichen Konsolen-Client (`oidc.frontendClientId`, verschieden von `oidc.clientId`) oder eine `oidc.audience`, damit die Konsolen-API nie Tokens des eigenen Service-Clients der API akzeptiert. Bereitgestellte Manager prüfen OFFLINE gegen den Client des Controllers (`oidc.clientId`) oder eine `oidc.audience` (eines von beiden ist erforderlich) und erhalten nie das Client-Secret.
- Bereitgestellte SAML-Konsolen benötigen `saml.idpSsoUrl`, `saml.idpCert` und `saml.idpIssuer` (die Entity-ID des IdP): Ohne `SAML_IDP_ISSUER` startet das Backend in Produktion nicht. Bestellungen, denen eine dieser Einstellungen fehlt, werden abgelehnt, bevor sie aufgegeben werden. Stacks, die früher ohne Entity-ID des IdP bereitgestellt wurden, müssen `SAML_IDP_ISSUER` in ihre Backend-Umgebung aufnehmen, bevor sie Images der Version 6.x beziehen.
- Die Bindung über die E-Mail-Adresse lässt sich auf Domains beschränken, die Sie kontrollieren: `OIDC_LINK_EMAIL_DOMAINS` / `SAML_LINK_EMAIL_DOMAINS` (kommagetrennt, ohne Beachtung der Groß-/Kleinschreibung). Ist die Variable gesetzt, wird ein bestehendes, nicht verknüpftes Konto nur gebunden, wenn seine E-Mail-Domain aufgeführt ist; andernfalls wird die Anmeldung mit `This email address is already in use by another account.` abgelehnt. Neue Konten folgen weiterhin den unten beschriebenen Regeln zur automatischen Anlage. Beim Start warnt die API einmalig, wenn die Bindung über die E-Mail-Adresse aktiv ist, keine Erlaubnisliste gesetzt ist und der Issuer jedem die Registrierung erlaubt (Microsoft `common` / `organizations` / `consumers`, Google, Apple, GitHub).
- Neue Konten werden standardmäßig bei der ersten Anmeldung in jedem Mandanten angelegt. Stehen mehrere Mandanten hinter einem IdP, setzen Sie `EXTERNAL_AUTH_AUTO_PROVISION_TENANTS` (kommagetrennte Mandanten-IDs oder `none`), damit IdP-Benutzer keinen leeren Mandanten für sich beanspruchen können; in allen anderen Mandanten können sich nur bestehende oder verknüpfbare Konten anmelden. Der erste Benutzer eines Mandanten wird atomar Administrator (gleichzeitige erste Anmeldungen können nicht beide Administrator werden).
- SAML Single Logout (SLO) ist nicht implementiert: Eine Abmeldung beim IdP beendet keine bestehende Konsolensitzung; verwenden Sie `POST /auth/logout` (oder machen Sie alle Sitzungen des Benutzers ungültig).
- Konsolensitzungen sind an die Methode gebunden, die sie ausgestellt hat: Nach einem Wechsel zwischen `users` und `saml` werden bestehende Sitzungen der anderen Methode abgelehnt.
- Gesperrte Benutzer werden abgelehnt; `tenant_id` pro Benutzer wird durchgesetzt
- Scopes von OIDC-Tokens werden nicht durchgesetzt (unverändert), Scopes von PATs schon

### SAML-Authentifizierung

SAML-2.0-Single-Sign-On. Die API ist der SAML-Service-Provider; nach einer geprüften Assertion stellt sie dasselbe Sitzungs-JWT aus wie im Modus „users“ (`amr: ["saml"]`).

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=saml
SAML_IDP_SSO_URL=https://idp.example.com/sso          # HTTP-Redirect binding
SAML_IDP_CERT="-----BEGIN CERTIFICATE-----..."        # PEM or bare base64; several allowed
SAML_IDP_ISSUER=https://idp.example.com/entity        # required in production: pin the IdP entity id
SAML_SP_ENTITY_ID=https://console.example.com         # default: origin of SAML_SP_ACS_URL
SAML_SP_ACS_URL=https://console.example.com/api/auth/saml/acs
SAML_FRONTEND_CALLBACK_URL=https://console.example.com/login/saml/callback
JWT_SECRET=your-jwt-secret-key
```

Optional: `SAML_NAMEID_FORMAT` (Standard `urn:oasis:names:tc:SAML:2.0:nameid-format:persistent`; `unspecified` lässt das Format weg; transiente NameIDs werden abgelehnt), `SAML_EMAIL_ATTRIBUTE` (Standard: `email`, `mail`, `urn:oid:0.9.2342.19200300.100.1.3`, der Claim emailaddress oder eine NameID im E-Mail-Format), `SAML_WANT_ASSERTIONS_SIGNED` / `SAML_WANT_RESPONSE_SIGNED` (Standard `true`; nicht beide `false`), `SAML_SP_PRIVATE_KEY` (AuthnRequests signieren), `SAML_SP_DECRYPTION_PRIVATE_KEY` (verschlüsselte Assertions), `SAML_CLOCK_SKEW_MS` (Standard `0`).

Laufzeitkonfiguration der Agent Console: `{ "authentication": { "config": { "type": "saml" } } }`.

**Ablauf**:

1. Die Konsole erzeugt einen PKCE-Verifier und öffnet `GET /api/auth/saml/login?code_challenge=…&redirect=/path`.
2. Der IdP sendet die Antwort per POST an `POST /api/auth/saml/acs`. Die API prüft Signatur, Audience (Entity-ID des SP), `InResponseTo` (einmalig verbraucht; unaufgeforderte bzw. vom IdP initiierte Antworten werden abgelehnt) und Assertion-Replays.
3. Die API leitet mit einem einmalig verwendbaren Code (60 s) auf `SAML_FRONTEND_CALLBACK_URL?code=…` weiter.
4. Die Konsole löst ihn unter `POST /api/auth/saml/token` mit `{ "code", "codeVerifier" }` ein und erhält das Sitzungs-JWT.

Mandantenfähige APIs: Die Browser-Weiterleitung auf `GET /api/auth/saml/login` kann keinen Header `X-Tenant` mitführen, daher übergibt die Konsole `tenant=<id>` (wie der Header gegen `TENANTS` geprüft). Der Mandant wird an den einmalig verwendbaren Relay State gebunden und am ACS wiederhergestellt; der Code-Austausch verlangt dann denselben Mandanten (`X-Tenant`).

`GET /api/auth/saml/metadata` liefert die SP-Metadaten für die Konfiguration des IdP. Die Abmeldung erfolgt wie im Modus „users“ über `POST /auth/logout`. Passwort-Anmeldung, Registrierung und lokale 2FA-Endpunkte sind nicht verfügbar. Identitätszuordnung, Rollen, Sperren und Mandanten funktionieren wie im OIDC-Modus (`external_provider = saml`, `external_subject` = NameID).

Der Agent Manager akzeptiert `api-key`, `oidc` oder `mtls` (er hat keine Konsole; siehe [Controller → Agent Manager über mTLS](#controller-agent-manager-über-mtls)). Mit `oidc` prüft er nur Tokens (keine Benutzerzuordnung); der Controller authentifiziert sich bei ihm mit Client Credentials (siehe [Client-Verwaltung](./client-management.md)). Bereitgestellte Manager setzen zusätzlich `OIDC_AUTHORIZED_PARTIES=<clientId>`, sodass nur der Client des Controllers sie aufrufen kann.

Bereitgestellte Manager prüfen Tokens OFFLINE (JWKS) mit `OIDC_AUTHORIZED_PARTIES=<controller client id>` und erhalten nie das Client-Secret. Ein kompromittierter Manager-Host kann daher keine Tokens erzeugen, die andere Manager oder der Controller akzeptieren würden. Verwenden Sie einen OIDC-Client pro Manager, wenn Sie Manager manuell konfigurieren. Der WebSocket des Managers (`/socket/agents`) verlangt beim Handshake dieselben Service-Zugangsdaten (statischer API-Schlüssel oder OIDC-Access-Token); nicht authentifizierte Sockets werden abgewiesen, bevor sie sich verbinden.

### Authentifizierung mit Benutzerkonten

Integrierte Benutzerregistrierung und -authentifizierung mit JWT-Tokens. Geeignet für eigenständige Bereitstellungen ohne externen Identity Provider.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=users
JWT_SECRET=your-jwt-secret-key
DISABLE_SIGNUP=false  # Set to true to disable self-registration
DISABLE_FORCE_LOGIN_2FA=false  # Default: force email OTP (or TOTP if enrolled) on every login
PRODUCT_NAME=Agenstra  # Issuer label on TOTP QR / authenticator entries (default: Forepath)
WEBAUTHN_RP_ID=example.com  # Optional: WebAuthn relying party ID (default: hostname of the first usable WEBAUTHN_ORIGINS / CORS_ORIGIN entry)
WEBAUTHN_ORIGINS=https://console.example.com  # Optional: console origins allowed for security keys (default: CORS_ORIGIN)
```

**Merkmale**:

- Benutzerregistrierung mit E-Mail-Adresse und Passwort
- E-Mail-Bestätigung mit 6-stelligen alphanumerischen Codes (atomar verbraucht; auch bei Nebenläufigkeit nur einmal verwendbar)
- Zurücksetzen des Passworts (Reset-Codes atomar verbraucht; auch bei Nebenläufigkeit nur einmal verwendbar)
- JWT-basierte Authentifizierung
- **2FA bei der Anmeldung** (standardmäßig erzwungen): E-Mail-OTP bei jeder Anmeldung, sofern kein Authenticator eingerichtet ist; mit `DISABLE_FORCE_LOGIN_2FA=true` wird 2FA rein optional. E-Mail-OTP-Codes werden atomar verbraucht (auch bei Nebenläufigkeit nur einmal verwendbar).
- Authenticator (TOTP), Sicherheitsschlüssel und Passkeys (WebAuthn) sowie optionale E-Mail-2FA in Selbstbedienung unter den Sicherheitseinstellungen; siehe [Sicherheitsschlüssel und Passkeys (WebAuthn)](#sicherheitsschlüssel-und-passkeys-webauthn)
- Passwortänderung in Selbstbedienung unter den Sicherheitseinstellungen (aktuelles Passwort, neues Passwort, Bestätigung; nur für das eigene Konto)
- Der Kontoname im TOTP-QR-Code bzw. im Authenticator verwendet `PRODUCT_NAME` (ersatzweise `Forepath`) plus die E-Mail-Adresse des Benutzers
- Administratoren können den Authenticator eines Benutzers oder alle seine Sicherheitsschlüssel entfernen (ist die Erzwingung aktiv und bleibt kein anderer starker Faktor übrig, gilt wieder E-Mail-OTP)
- Der erste registrierte Benutzer erhält die Admin-Rolle
- Benutzerverwaltung durch Administratoren (CRUD-Operationen)
- Optionales Deaktivieren der Registrierung für ein kontrolliertes Onboarding
- **Persönliche Zugriffstoken (PATs)** für Automatisierung über Maschinen und API (siehe unten)

### Persönliche Zugriffstoken (Modi users, oidc und saml)

An Benutzer gebundene Tokens für Skripte und CI. Sie sind **kein** Anmeldepasswort für die Konsole. **Nicht verfügbar**, wenn `AUTHENTICATION_METHOD=api-key` oder `mtls` gesetzt ist.

| Thema                         | Verhalten                                                                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anlegen / ändern / widerrufen | Konsolenseite **Persönliche Zugriffstoken** (`/settings/tokens`); nur in einer interaktiven Konsolensitzung (Passwort-, OIDC- oder SAML-Sitzung)                                                                                                                                      |
| Austausch                     | `POST /auth/token` nur mit `{ "token": "fp_pat_…" }` (ohne E-Mail-Adresse) → JWT mit `amr: ["pat"]` und `scopes`                                                                                                                                                                      |
| Rohes PAT als Bearer          | Nur auf den Routen der [OpenAI-kompatiblen API](./openai-compatible-api.md) und beim [MCP-Server](./mcp-server.md): `Authorization: Bearer fp_pat_…` wird im Prozess wie bei `POST /auth/token` ausgetauscht (60 s Cache, Fehlversuche pro Adresse begrenzt); überall sonst abgelehnt |
| Konsole                       | Die Anmeldung lehnt Secrets `fp_pat_` ab; die SPA lehnt JWTs ab, deren `amr` `pat` enthält                                                                                                                                                                                            |
| WebSockets                    | Nur mit dem Scope `websocket:<socket>:read` des Sockets; jedes Ereignis ist durch seine Domain-Scopes begrenzt (siehe [WebSockets](#websockets))                                                                                                                                      |
| OIDC / SAML                   | Die lokale Zeile in `users` wird bei der ersten Anmeldung verknüpft (`external_subject`); Verwaltung und Austausch von PATs erfordern `JWT_SECRET`                                                                                                                                    |
| Scopes                        | `AGENSTRA_PAT_SCOPES` (siehe [Scope-Modell](#scope-modell)); jeweils über `@RequireScopes` durchgesetzt                                                                                                                                                                               |

Im Vergleich zu `STATIC_API_KEY` sind PATs benutzerbezogen, auf Scopes beschränkt und rotierbar und gewähren standardmäßig keine tenantübergreifenden Administratorrechte.

Eine Änderung eines Tokens betrifft nur **Name** und **Scopes**; das Secret wird dabei nie rotiert. Ausgetauschte PAT-JWTs enthalten `patId`; jede Anfrage prüft die PAT-Zeile erneut, sodass **Widerruf**, **Ablauf** und **Änderungen der Scopes** sofort wirken. Auch eine **Herabstufung der Rolle** wirkt sofort: Die Rollen einer Anfrage stammen aus dem aktuellen Benutzer in der Datenbank (nicht aus dem JWT-Claim), reine Admin-Scopes werden aus den wirksamen Berechtigungen entfernt, und eine Rollenänderung erhöht `tokenVersion`, sodass ausstehende JWTs abgelehnt werden.

#### Scope-Modell

Scopes folgen dem Schema `<resource>:<level>` mit drei hierarchischen Stufen pro Ressource (ähnlich den Token-Berechtigungen bei GitHub):

| Stufe   | Gewährt                                                                                                                       | Schließt ein       |
| ------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `read`  | Leseoperationen außerhalb des Admin-Bereichs                                                                                  | —                  |
| `write` | Alle weiteren Operationen außerhalb des Admin-Bereichs für die Ressource                                                      | `read`             |
| `admin` | Operationen, die Administratoren und ihrer Konsole / API vorbehalten sind (zusätzlich Admin- oder Manager-Rolle erforderlich) | `write` und `read` |

`:admin`-Scopes können nur Administratoren und Managern gewährt werden und werden aus den wirksamen Berechtigungen entfernt, wenn der Benutzer keines von beiden ist. Routen ohne `@RequireScopes` lehnen PATs ab (Fail-Closed). Den erforderlichen Scope jeder Operation führt die OpenAPI-Spezifikation als Rollennamen in ihrer Sicherheitsanforderung `bearerAuth` auf.

| Ressource           | Stufen               | Umfasst                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `clients`           | read / write / admin | Workspaces, Mitglieder, Bereitstellung, Isolation, Egress, Konfigurationsüberschreibungen, OpenCode-Konfiguration für Workspace und Agenten, Provider-/MCP-Kataloge; admin: OpenCode-Konfiguration und Schichtdateien der Instanz (`/admin/opencode/config`, `/admin/opencode/config/files`), Controller-Einstellungen (`/admin/settings`) |
| `agents`            | read / write         | CRUD für Agenten, Modelle, Antworten auf Berechtigungs- und Rückfragen, Autonomie, Starten/Stoppen/Neustarten                                                                                                                                                                                                                              |
| `agent_files`       | read / write         | Dateien im Agent-Workspace und Workspace-Suche (write: Dateien bearbeiten, neu indizieren)                                                                                                                                                                                                                                                 |
| `agent_environment` | read / write         | Umgebungsvariablen des Agenten                                                                                                                                                                                                                                                                                                             |
| `agent_chats`       | read / write         | Chat-Sitzungen und -Nachrichten, Chat-Pläne, geplante Agentenaufgaben (wer einer Aufgabe Operationen gewährt, benötigt auch deren entsprechende Scopes, siehe unten)                                                                                                                                                                       |
| `agent_vcs`         | read / write         | Git-Status/-Branches/-Diff; write: Stage, Commit, Push, Pull, Rebase, Branches, Prüfungen von Automatisierungsbefehlen                                                                                                                                                                                                                     |
| `deployments`       | read / write         | Deployment-Workflows, Läufe, Jobs und Logs des Workspace (`/clients/:id/deployments/*`); write: auslösen, abbrechen, synchronisieren sowie Workflow-Verwaltung (Workspace-Admin)                                                                                                                                                           |
| `agent_vnc`         | write                | Tickets für Remote-Desktop-Sitzungen (Maschinen-Tokens benötigen zusätzlich `websocket:vnc:write`)                                                                                                                                                                                                                                         |
| `tickets`           | read / write         | Tickets, Kommentare, Aktivität, Ticket-Automatisierung (wer Operationen gewährt oder freigibt, benötigt auch deren entsprechende Scopes, siehe unten)                                                                                                                                                                                      |
| `knowledge`         | read / write         | Wissensbaum, Seiten, Beziehungen                                                                                                                                                                                                                                                                                                           |
| `attachments`       | read / write         | Anhänge an Tickets, Wissensseiten und Chats                                                                                                                                                                                                                                                                                                |
| `graph`             | read / write         | Umgebungs-, Workspace- und globale Graphen; write: neu aufbauen. PATs benötigen zusätzlich die entsprechenden Scopes (`agent_files`, `agent_chats`, `tickets`, `knowledge`)                                                                                                                                                                |
| `statistics`        | read / admin         | Workspace- und Gesamtstatistiken; admin: Admin-Übersicht (`/admin/overview`)                                                                                                                                                                                                                                                               |
| `notifications`     | read / write         | Eigener Verlauf der In-App-Benachrichtigungen (`/in-app-notifications`); write: als gelesen markieren, entfernen, leeren                                                                                                                                                                                                                   |
| `action_center`     | admin                | To-dos und Stummschaltungen der Aufgabenzentrale (`/admin/action-center`)                                                                                                                                                                                                                                                                  |
| `websocket:clients` | read / write         | `socket/clients` (Chat, Agenten-Relay, Pläne); write: Chat senden / Prompt verbessern / Ticketinhalt / Dateiaktualisierungen, Planaktionen                                                                                                                                                                                                 |
| `websocket:status`  | read / write         | `socket/status` (Umgebungsstatus); write: Umgebungen / Chats als gelesen markieren, aktive Umgebung festlegen (markiert sie automatisch als gelesen)                                                                                                                                                                                       |
| `websocket:tickets` | read                 | `socket/tickets` (Ereignisse des Ticket-Boards)                                                                                                                                                                                                                                                                                            |
| `websocket:live`    | read                 | `socket/live` (Hinweise, dass sich ein Eintrag geändert hat; nur für Bereiche, deren Lese-Scope das Token hat)                                                                                                                                                                                                                             |
| `websocket:pages`   | read                 | `socket/pages` (Ereignisse des Wissens-Boards)                                                                                                                                                                                                                                                                                             |
| `websocket:vnc`     | write                | Remote-Desktop-WebSocket (erforderlich, um mit einem Maschinen-Token ein VNC-Ticket zu erzeugen)                                                                                                                                                                                                                                           |
| `connections`       | admin                | Atlassian-Kontextimport und CI/CD-Deployment-Verbindungen (`/connections/*`)                                                                                                                                                                                                                                                               |
| `users`             | admin                | Benutzerverwaltung                                                                                                                                                                                                                                                                                                                         |
| `webhooks`          | admin                | Webhook-Endpunkte                                                                                                                                                                                                                                                                                                                          |
| `mcp`               | write                | Zugang zum [MCP-Server](./mcp-server.md) für KI-Clients; was der Client darf, bestimmen die anderen Scopes. Nur für PATs, nicht für Apps, und nie Teil von „Alle auswählen“                                                                                                                                                                |
| `updates`           | admin                | Prüfung auf Anwendungsupdates                                                                                                                                                                                                                                                                                                              |

**Berechtigungen für unbeaufsichtigte Agentenarbeit.** Ein Token darf einem Agenten nicht mehr erlauben, als es selbst darf. Legt ein PAT eine geplante Agentenaufgabe an, ändert oder gibt sie frei, oder ändert bzw. gibt es eine Ticket-Automatisierung frei, benötigt es zusätzlich den entsprechenden Scope jeder Operation, die es gewährt (andernfalls 403 `Insufficient token scope`):

| Gewährt                                                                                                        | Zusätzlich erforderlich |
| -------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `allowedContentWrites` `ticket.*`                                                                              | `tickets:write`         |
| `allowedContentWrites` `page.*`                                                                                | `knowledge:write`       |
| `allowedContentWrites` `plan.*`                                                                                | `agent_chats:write`     |
| `allowedDeploymentOperations` `deployment.*`                                                                   | `deployments:write`     |
| `allowedHandoffAgentIds` einer Aufgabe (nicht leer)                                                            | `agents:read`           |
| Ticket-Automatisierung freigeben oder ohne Freigabe laufen lassen (committet und pusht die Arbeit des Agenten) | `agent_vcs:write`       |

Änderungen an Aufgaben prüfen nur die Berechtigungen, die sie setzen; die Freigabe einer Aufgabe oder Automatisierung prüft alles, was sie enthält. Interaktive Sitzungen und der API-Schlüssel sind nicht betroffen. Agenten, die ihre eigenen Aufgaben über den MCP-Server `agenstra` verwalten, sind keine PAT-Aufrufer (ihre Änderungen warten immer auf die Freigabe durch einen Benutzer).

Gespeicherte Tokens wurden auf dieses Modell migriert (`RefactorPersonalAccessTokenScopes1793600000000`). Alte Scopes, die sich nur durch zusätzliche Schreibrechte hätten abbilden lassen, wurden entfernt; betroffene Tokens müssen neu ausgestellt werden.

#### WebSockets

PAT-JWTs und App-Access-Tokens (Maschinen-Tokens) können die Socket.IO-Namespaces wie Konsolensitzungen nutzen, mit denselben Einschränkungen wie die REST-API. Interaktive Sitzungen und `STATIC_API_KEY` sind nicht betroffen.

| Thema                         | Verhalten                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verbindung                    | `Authorization: Bearer <JWT>` (Header oder `auth.Authorization`) plus `websocket:<socket>:read` für diesen Namespace; andernfalls wird der Handshake abgelehnt                                                                                                                                                                                                                        |
| Eingehende Ereignisse         | Jedes Ereignis benötigt seinen Socket-Scope (`:write` für zustandsändernde Ereignisse) **und** die Domain-Scopes seines REST-Pendants (z. B. `chat` → `websocket:clients:write` + `agent_chats:write`). Nicht aufgeführte Ereignisse werden abgelehnt (`error`)                                                                                                                       |
| Ausgehende Ereignisse         | Jedes Ereignis benötigt die Domain-Scopes seines REST-Pendants (z. B. `fileUpdateNotification` → `agent_files:read`); Ereignisse, die das Token nicht lesen darf, werden nie zugestellt, unbekannte Ereignisse verworfen                                                                                                                                                              |
| Einschränkungen des Benutzers | Die Workspace-Mitgliedschaft gilt wie bei REST; Tokens von Administratoren erhalten keine Admin-Ausnahme der Konsole. Der Status-Socket sendet einem Token nur seinen eigenen Snapshot / seine eigenen Patches                                                                                                                                                                        |
| Kontext                       | Ticket-, Wissens- und Anhangskontext in Chat- / Plan-Payloads (ausdrücklich oder automatisch angereichert) wird verworfen, sofern das Token nicht `tickets:read`, `knowledge:read` bzw. `attachments:read` hat                                                                                                                                                                        |
| Nie erlaubt                   | Terminal-Ereignisse des Agenten (`createTerminal`, `terminalInput`, …): Shell-Zugriff bleibt interaktiven Sitzungen vorbehalten                                                                                                                                                                                                                                                       |
| Laufende Prüfungen            | Jedes eingehende Ereignis prüft das Token erneut wie eine REST-Anfrage (Widerruf, Scope-Änderung, Sperre, Herabstufung, App-Autorisierung); Sockets, die nur zuhören, werden alle `SOCKET_MACHINE_SESSION_REVALIDATE_MS` (Standard 60 s) erneut geprüft. Schlägt die Prüfung fehl oder läuft das JWT ab, wird der Socket geschlossen; verbinden Sie sich mit einem neuen Token erneut |

Die Scope-Zuordnungen pro Ereignis liegen in `agenstra-websocket.scopes.ts` (Produkt) und bauen auf den gemeinsamen Hilfsfunktionen in `@forepath/identity/backend` auf (`websocketScope`, `socketRoomsForUser`, `attachMachineSocketSession`).

### Apps (Autorisierung für Drittanbieter; Modi users, oidc und saml)

Administratoren können **Apps** registrieren: externe Anwendungen, die im Namen von Benutzern handeln, nachdem diese sie autorisiert haben (ähnlich wie OAuth-Apps bei GitHub). Apps verwenden den [Scope-Katalog der PATs](#scope-modell). **Nicht verfügbar**, wenn `AUTHENTICATION_METHOD=api-key` oder `mtls` gesetzt ist.

| Thema                   | Verhalten                                                                                                                                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Verwaltung              | Konsolenseite **Apps** (`/apps`, Administratoren, nur in einer interaktiven Sitzung): Name, Beschreibung, Rücksprung-URL, Scopes. Die App-ID ist die UUID der Zeile; das App-Secret (`fp_aps_…`) wird einmal angezeigt und nur als bcrypt-Hash gespeichert                                       |
| Rücksprung-URL          | Absolute `https`-URL (`http` nur für `localhost` / `127.0.0.1`), ohne Zugangsdaten, ohne Fragment. Weiterleitungen gehen immer nur an die registrierte URL (keine vom Aufrufer übergebene Redirect-URI)                                                                                          |
| Freigabeseite           | `/authorize?app_id=<uuid>&state=<opaque>[&code_challenge=<S256>&code_challenge_method=S256]`; zeigt bei Bedarf zuerst die Anmeldemaske, dann Name, Beschreibung und Scopes der App                                                                                                               |
| Scope-Obergrenze        | Ein Benutzer gewährt von den angeforderten Scopes nur die, die seine eigene Rolle gewähren darf (`:admin`-Scopes nur für Administratoren und Manager); der Rest wird als „nicht gewährt“ angezeigt. Die Obergrenze wird bei jeder Anfrage erneut angewendet                                      |
| Zweiter Faktor          | Die Zustimmung zu einer neuen (oder geänderten) Autorisierung erfordert die 2FA des Benutzers: Authenticator-Code oder ein per E-Mail gesendeter Code, wenn E-Mail-2FA aktiviert oder erzwungen ist. OIDC- / SAML-Konten verlassen sich auf die MFA des IdP                                      |
| Zustimmung überspringen | Eine bestehende, aktuelle Autorisierung leitet sofort mit einem neuen Code zurück (ohne Zustimmung, ohne 2FA)                                                                                                                                                                                    |
| Weiterleitung           | Zugestimmt: `status=approved&app_id&code&state`. Abgelehnt: `status=denied&error=access_denied&error_description&state`. Kein gewährbarer Scope: `status=error&error=invalid_scope`                                                                                                              |
| Token-Austausch         | `POST /auth/apps/token` (öffentlich, Rate Limit, Server-zu-Server) mit `app_id`, `app_secret` und entweder dem `code` (+ `code_verifier`) oder einem `refresh_token`; liefert ein Access-JWT (1 h) und ein Refresh-Token                                                                         |
| Gültigkeitsdauer        | Autorisierungen laufen nie ab. Codes sind nur einmal verwendbar (10 min); Refresh-Tokens werden bei jeder Verwendung rotiert. Wird ein Code oder ein altes Refresh-Token erneut eingereicht, wird die betroffene Sitzung widerrufen                                                              |
| Access-Tokens           | JWT mit `amr: ["pat", "app"]`, `scopes`, `appId`, `appSessionId`. Wird genau wie PAT-JWTs behandelt: Fail-Closed über `@RequireScopes`, keine Routen, die interaktiven Sitzungen vorbehalten sind (Token-/App-Verwaltung, 2FA, Passwort), [WebSockets](#websockets) nur mit `websocket:*`-Scopes |
| Laufende Prüfungen      | Jede Anfrage prüft Sitzung, Autorisierung, App, Benutzer (gesperrt, unbestätigt, Mandant, Token-Version) und die wirksamen Scopes erneut; jede Abweichung führt zur Ablehnung des Tokens, sodass die App es aktualisiert                                                                         |
| Erneute Autorisierung   | Erhält die App einen Scope (oder kann der Benutzer inzwischen mehr gewähren), behalten Tokens die zuvor zugestimmten Scopes, und die Token-Antwort setzt `reauthorization_required: true`; die Freigabeseite fragt erneut                                                                        |
| Widerruf                | Administratoren widerrufen eine oder alle Autorisierungen einer App; Benutzer widerrufen ihre eigenen unter **Autorisierte Apps** (`/settings/apps`). Ein Widerruf beendet alle Sitzungen und erzwingt beim nächsten Mal den vollständigen Zustimmungsablauf                                     |

Wirksame Scopes eines App-Tokens = zugestimmte Scopes ∩ aktuelle Scopes der App ∩ Scopes, die die aktuelle Rolle des Benutzers gewähren darf. Das Entfernen eines Scopes aus der App oder die Herabstufung des Benutzers wirkt sofort; ein neuer Scope erfordert eine erneute Autorisierung.

Beispiel für einen Token-Austausch:

```bash
curl -X POST https://<host>/api/auth/apps/token \
  -H 'Content-Type: application/json' \
  -d '{"grant_type":"authorization_code","app_id":"<app id>","app_secret":"fp_aps_…","code":"fp_apc_…"}'
# → { "access_token": "…", "token_type": "Bearer", "expires_in": 3600, "refresh_token": "fp_apr_…",
#     "scope": "tickets:read", "scopes": ["tickets:read"], "reauthorization_required": false, "user": { … } }
```

## Konsolenmodi (Benutzer und Admin)

Die Seitenleiste der Konsole hat zwei Modi. Der Modus **Benutzer** listet die Workspace-Seiten auf (Workspaces, Tickets, Wissen, Pläne, Aufgaben, Pipelines, Graphen, Audit). Der Modus **Admin** zeigt **Übersicht** direkt an und fasst die übrigen Verwaltungsseiten in Bereichen zusammen; jeder Bereich ist ein Eintrag, der ein Popover mit seinen Seiten öffnet: **Agenten** (Agent-Konfiguration, Verbindungen) und **System** (Benutzer, Apps, Webhooks, Updates, Einstellungen; Manager sehen Apps und Einstellungen nicht). Ein Bereichseintrag ist hervorgehoben, solange eine seiner Seiten geöffnet ist, und trägt das Updates-Badge seiner Seiten. Administratoren und Manager wechseln über den Eintrag **Modus** unten in der Seitenleiste (ein Popover mit _Benutzer_ und _Admin_, der aktive Modus ist markiert); normale Benutzer haben nur den Benutzermodus und sehen keinen Eintrag „Modus“. Der Eintrag „Modus“ hat eine leichte Tönung in der Primärfarbe, die in beiden Modi gleich aussieht. Einträge der Seitenleiste und des Popovers zeigen ihr Icon mit der Bezeichnung daneben. Die Seitenleiste startet auf die Icons eingeklappt, und der Schalter unten klappt sie aus oder ein (die Wahl merkt sich der Browser). Auf kleinen Bildschirmen zeigt die Seitenleiste nur die Icons, und der Schalter klappt sie über der Seite aus.

- Ein Wechsel öffnet die Startseite des gewählten Modus: Workspaces (`/clients`) im Benutzermodus, die Admin-Übersicht (`/overview`) im Adminmodus. Das Logo führt zur Startseite des aktuellen Modus.
- Der Modus folgt der Seite: Verwaltungsseiten wechseln in den Adminmodus, die übrigen Seiten in den Benutzermodus; Audit und die Kontoseiten (Sicherheit, Tokens, Apps) behalten den aktuellen Modus bei.
- Nach der Anmeldung (sowie für `/` oder unbekannte URLs) öffnet die Konsole die Startseite des höchsten verfügbaren Modus: für Administratoren und Manager die Admin-Übersicht, sonst Workspaces (`/clients`).
- Deep Links haben Vorrang: Eine im abgemeldeten Zustand aufgerufene Seite öffnet sich nach der Anmeldung (Anmeldungen per Passwort, API-Schlüssel und mTLS setzen nur Pfade derselben App fort; OIDC und SAML kehren über den Identity Provider zurück), und der Modus folgt dieser Seite.

## Ablauf der Authentifizierung mit Benutzerkonten

### Registrierung

1. Der Benutzer registriert sich mit E-Mail-Adresse und Passwort
2. Das System prüft, ob die Registrierung aktiviert ist (Umgebungsvariable `DISABLE_SIGNUP`)
3. Ist die Registrierung deaktiviert, antwortet sie mit 503 Service Unavailable
4. Ist sie aktiviert, wird das Benutzerkonto angelegt:
   - Erster Benutzer: automatisch bestätigt und mit der Admin-Rolle versehen
   - Weitere Benutzer: erhalten per E-Mail einen 6-stelligen alphanumerischen Bestätigungscode (über eine Queue; siehe [E-Mail-Benachrichtigungen](./email-notifications.md))

### E-Mail-Bestätigung

1. Der Benutzer erhält den Bestätigungscode per E-Mail (6 alphanumerische Zeichen: Großbuchstaben und Ziffern)
2. Der Benutzer gibt auf der Bestätigungsseite E-Mail-Adresse und Code ein
3. Das System prüft den Code und verbraucht ihn atomar (von gleichzeitigen Bestätigungen kann nur eine erfolgreich sein)
4. Der Benutzer kann sich jetzt anmelden

Wurde die Bestätigungsseite geschlossen, bevor der Code eingegeben wurde, erklärt die Bestätigungs-E-Mail, wie es weitergeht: Melden Sie sich erneut mit derselben E-Mail-Adresse an (die App kehrt zur Bestätigungsseite zurück), oder öffnen Sie `/confirm-email` und geben Sie E-Mail-Adresse und Code manuell ein.

#### Bestätigung durch Administratoren

Administratoren können Konten ohne den Ablauf mit per E-Mail gesendetem Code anlegen oder ihnen eine neue Adresse geben, z. B. für Benutzer, die stellvertretend verwaltet werden und sich noch nicht anmelden:

- `POST /api/users` und `POST /api/users/{id}` akzeptieren `emailConfirmed` (Standard `false`): Die E-Mail-Adresse wird sofort bestätigt, und es wird keine Bestätigungs-E-Mail gesendet
- Außerdem akzeptieren sie `sendConfirmationEmail` (Standard `true`): Mit `false` bleibt das Konto unbestätigt, und es wird kein Code gesendet oder gespeichert
- Bei einer Änderung gelten beide Optionen nur, wenn sich die E-Mail-Adresse ändert
- `POST /api/users/{id}/confirm-email` bestätigt eine unbestätigte E-Mail-Adresse ohne Code und verwirft einen noch offenen Code (idempotent)
- Die Benutzerverwaltung bietet diese Optionen als Kontrollkästchen in den Dialogen zum Anlegen und Bearbeiten sowie als Zeilen- oder Massenaktion **E-Mail bestätigen** an
- Die öffentliche Registrierung (`POST /api/auth/register`) akzeptiert diese Optionen nicht; ohne sie gilt das Standardverhalten

### Anmeldung

1. Der Benutzer gibt E-Mail-Adresse und Passwort ein
2. Das System prüft die Zugangsdaten
3. Das System prüft, ob die E-Mail-Adresse bestätigt ist
4. Das System prüft, ob das Konto gesperrt ist (`locked_at` muss null sein)
5. Sind alle Prüfungen erfolgreich, wird ein JWT-Token ausgestellt
6. Die Konsole hält das Access-Token nur im Speicher (nie im Web Storage) und sendet es als `Authorization: Bearer` bei API-Anfragen und Socket.IO-Handshakes; siehe [Konsolensitzung im Browser](#konsolensitzung-im-browser)

Sind die Zugangsdaten gültig, die E-Mail-Adresse aber noch nicht bestätigt, antwortet die Anmeldung mit `401` und dem Code `EMAIL_NOT_CONFIRMED`, und das Frontend leitet mit vorausgefüllter E-Mail-Adresse auf `/confirm-email` weiter.

### Passwort zurücksetzen

1. Der Benutzer fordert mit seiner E-Mail-Adresse das Zurücksetzen des Passworts an
2. Das System sendet per E-Mail einen 6-stelligen alphanumerischen Reset-Code
3. Der Benutzer gibt E-Mail-Adresse, Code und neues Passwort ein
4. Das System prüft den Code und verbraucht ihn atomar, während es das Passwort aktualisiert (von gleichzeitigen Zurücksetzungen kann nur eine erfolgreich sein)
5. Der Benutzer kann sich mit dem neuen Passwort anmelden

## Registrierung deaktivieren

Wenn `DISABLE_SIGNUP=true` gesetzt ist:

### Verhalten im Backend

- Der Endpunkt `POST /api/auth/register` antwortet mit `503 Service Unavailable` und der Meldung „Signup is disabled“
- Die Selbstregistrierung ist vollständig deaktiviert
- Das Anlegen von Benutzern durch Administratoren über `POST /api/users` bleibt für das Onboarding verfügbar

### Verhalten im Frontend

- Der Link „Konto erstellen“ ist auf der Anmeldeseite ausgeblendet
- Ein direkter Aufruf von `/register` leitet auf `/login` weiter
- Benutzer müssen von Administratoren angelegt werden

### Konfiguration

**Backend**:

```bash
DISABLE_SIGNUP=true
```

**Frontend** (über CONFIG-JSON):

```json
{
  "authentication": {
    "type": "users",
    "disableSignup": true
  }
}
```

Die Frontend-Konfiguration sollte der Backend-Einstellung `DISABLE_SIGNUP` entsprechen, damit sich beide einheitlich verhalten.

## Benutzerrollen

### Admin-Rolle

- Voller Zugriff auf alle Funktionen
- Benutzerverwaltung (Benutzer anlegen, lesen, ändern, löschen)
- Kann Benutzerkonten sperren und entsperren
- Kann Benutzer über `POST /api/users` anlegen
- Der erste Benutzer im System erhält automatisch die Admin-Rolle

### Manager-Rolle

Manager nutzen die Verwaltungskonsole und die API wie Administratoren, mit drei Ausnahmen, die Administratoren vorbehalten bleiben:

- Systemeinstellungen (`/system-settings`, `/api/admin/settings`)
- Verwaltung der Identity-Apps (`/apps`)
- die Konten von Managern und Administratoren: Manager sehen jedes Konto in der Benutzerverwaltung, können aber nur normale Benutzer anlegen und nur bei normalen Benutzern bearbeiten, sperren, entsperren, bestätigen, die 2FA zurücksetzen, löschen oder Tokens widerrufen. Sie können weder die Manager- noch die Admin-Rolle vergeben (die API antwortet mit `403`)

Managern können `:admin`-PAT-Scopes gewährt werden; Routen, die Administratoren vorbehalten sind, bleiben ihnen unabhängig von den Scopes verschlossen. Nur Administratoren können die Manager-Rolle zuweisen.

### Benutzerrolle

- Normaler Benutzerzugriff
- Kann keine anderen Benutzer verwalten
- Kann das eigene Passwort ändern
- Kann das eigene Profil aktualisieren

## Benutzerverwaltung durch Administratoren

Administratoren verwalten Benutzer über die Benutzerverwaltung oder die API:

### Benutzer anlegen

- Der Administrator legt den Benutzer über `POST /api/users` an
- Benutzer, die nicht die ersten sind, erhalten eine Bestätigungs-E-Mail (es sei denn, der Administrator verzichtet darauf, siehe [Bestätigung durch Administratoren](#bestätigung-durch-administratoren))
- Der Benutzer muss seine E-Mail-Adresse vor der Anmeldung bestätigen

### Benutzer ändern

- Der Administrator kann die Benutzerdaten ändern
- Änderungen der E-Mail-Adresse erfordern eine Bestätigung
- Passwortänderungen wirken sofort

### Benutzer löschen

- Der Administrator kann Benutzer löschen
- Beim Löschen werden alle Daten des Benutzers entfernt

### Benutzer sperren / entsperren

- Der Administrator kann Benutzer über `POST /api/users/:id/lock` sperren
- Der Administrator kann Benutzer über `POST /api/users/:id/unlock` entsperren
- Gesperrte Benutzer können sich nicht anmelden, solange `locked_at` einen Zeitstempel enthält
- Bestehende JWTs funktionieren ab dem nächsten API-Aufruf nicht mehr, sobald ein Benutzer gesperrt (oder gelöscht) ist: Der Server lädt die Benutzerzeile neu und lehnt gesperrte oder fehlende Konten ab
- In den Modi **oidc** und **saml** wird dieselbe Zeile in `users` herangezogen, nachdem ein gültiges Token bzw. eine gültige Assertion akzeptiert wurde: HTTP-Anfragen schlagen mit 401 fehl, wenn der verknüpfte Benutzer gesperrt ist, und die WebSocket-Authentifizierung verweigert Verbindungen, wenn die verknüpfte Zeile gesperrt ist
- Administratoren können sich nicht selbst sperren oder entsperren

## Sicherheitsfunktionen

### Passwortsicherheit

- Passwörter werden mit bcrypt gehasht
- Eine Mindestlänge für Passwörter wird durchgesetzt
- Bei der Registrierung muss das Passwort bestätigt werden

### Token-Sicherheit

- Interaktive Access-Tokens laufen nach 15 Minuten ab und werden über die Refresh-Sitzung erneuert (siehe [Sitzungsmodell](#sitzungsmodell-modi-users-und-saml))
- Die Konsole speichert Sitzungstokens nie im Web Storage (siehe [Konsolensitzung im Browser](#konsolensitzung-im-browser))
- Tokens enthalten Benutzer-ID, E-Mail-Adresse, Rolle und einen Claim für die Token-Version (`tv`)
- Jede authentifizierte Anfrage im Modus **users** prüft, ob der Benutzer noch existiert, nicht gesperrt ist (`locked_at` null) und ob die Token-Version des JWT mit der `token_version` des Benutzers in der Datenbank übereinstimmt
- **Abmelden** (`POST /api/auth/logout`) widerruft standardmäßig die aktuelle JWT-Sitzung; optional erhöht `invalidateAllSessions: true` die `token_version` und beendet jede Sitzung
- **Passwortänderung** erhöht `token_version`, beendet jede andere Sitzung und jede App-Sitzung und stellt die aktuelle Sitzung neu aus; persönliche Zugriffstoken bleiben gültig
- **Zurücksetzen des Passworts** und **Sperre durch Administratoren** beenden jede Sitzung, jede App-Sitzung und jedes persönliche Zugriffstoken; **Passwortänderungen durch Administratoren** beenden Sitzungen und App-Sitzungen
- Im Modus **oidc** verwaltet der IdP den Lebenszyklus der Sitzung (das App-Backend stellt keine Konsolen-JWTs aus); mit `OIDC_TOKEN_VALIDATION=ONLINE` funktionieren widerrufene IdP-Sitzungen sofort nicht mehr
- Im Modus **saml** stellt das Backend dasselbe Sitzungs-JWT aus wie im Modus „users“ (`amr: ["saml"]`), sodass Abmeldung, Token-Version und Widerruf gelten
- Jede authentifizierte Anfrage in den Modi **oidc** / **saml** wendet dieselbe Sperrprüfung gegen die lokale Benutzerzeile an
- Die SPA registriert einen HTTP-Interceptor (`getUsersSessionInvalidationInterceptor`), der in den Modi **users**, **saml** oder **oidc** bei einem 401 mit sitzungsbeendenden Meldungen (gesperrtes Konto, ungültiges/abgelaufenes Token usw.) die Abmeldung auslöst. In den Modi users / saml erneuert er die Sitzung zunächst einmal und wiederholt die Anfrage (das Access-Token kann einfach abgelaufen sein) und beendet erst dann die Sitzung im Speicher; im Modus oidc beenden die bestehenden Abmelde-Effekte die IdP-Sitzung und führen die Oberfläche zurück zur Anmeldung

### Sitzungsmodell (Modi users und saml)

Interaktive Anmeldungen (Passwort-Anmeldung, SAML-Code-Austausch) starten eine **Sitzung**: eine Zeile in `identity_refresh_sessions`, deren ID die Sitzungs-ID ist. Die Antworten von `POST /api/auth/login`, `POST /api/auth/saml/token`, `POST /api/auth/refresh` und den Routen, die die Sitzung neu ausstellen (Passwort ändern, TOTP bestätigen / deaktivieren, E-Mail-2FA deaktivieren), enthalten:

| Feld                 | Beschreibung                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| `access_token`       | HS256-JWT, 15 Minuten, mit `iss` / `aud` und `sid` (Sitzungs-ID). Nur im Speicher halten                 |
| `expires_in`         | Lebensdauer des Access-Tokens in Sekunden (`900`)                                                        |
| `csrf_token`         | An die Sitzung gebunden; beim Cookie-Transport als `X-CSRF-Token` bei `POST /api/auth/refresh` mitsenden |
| `refresh_token`      | Nur beim Body-Transport (Request-Header `X-Session-Transport: body`, von den Desktop-Konsolen verwendet) |
| `refresh_expires_in` | Nur beim Body-Transport: Sekunden bis zum absoluten Ablauf der Sitzung                                   |
| `user`, `message`    | Wie bisher (Anmeldung / SAML / Refresh liefern `user`; Routen, die neu ausstellen, liefern `message`)    |

**Transport des Refresh-Tokens**

- **Cookie** (Standard): `Set-Cookie: __Host-fp_session=…; Path=/; Max-Age=<absolute remaining>; HttpOnly; Secure; SameSite=Strict`. Auf reinen HTTP-Hosts außer `localhost` / `127.0.0.1` (lokale Stacks, die über eine LAN-Adresse erreicht werden) heißt das Cookie `fp_session` und hat kein `Secure` (`SameSite=None` fällt dort auf `Lax` zurück); unter HTTPS oder wenn `NODE_ENV` nicht gesetzt / `production` ist, wird es nie verwendet (hinter einem TLS-terminierenden Proxy setzen Sie `TRUST_PROXY`, damit die API HTTPS erkennt). Browser müssen die Auth-Routen mit Credentials aufrufen, und `CORS_ORIGIN` muss die Origins der Konsolen auflisten (CORS antwortet nur bei einer expliziten Origin-Liste mit Credentials).
- **Body** (`X-Session-Transport: body`): `refresh_token` im Antwort-Body, kein Cookie; der Client hält das Token in einem vom Betriebssystem geschützten Speicher und sendet es als `{ "refresh_token": "…" }` an `POST /api/auth/refresh`.

**`POST /api/auth/refresh`** (öffentlich, 30 Anfragen pro Minute und Adresse) rotiert das Refresh-Token bei jedem Aufruf (atomares Compare-and-Set):

- Cookie-Transport: Die Anfrage muss einen `Origin` aus der CORS-Erlaubnisliste und das `X-CSRF-Token` der Sitzung enthalten, andernfalls `403` mit `code: CSRF_INVALID`.
- Das zuletzt wegrotierte Token wird weitere 30 Sekunden akzeptiert (parallele Tabs): Es liefert ein neues Access-Token ohne neues Refresh-Token und ohne `Set-Cookie`. Wird es später, nach Ablauf dieser Kulanzzeit, vorgelegt, gilt das als Diebstahl: Die gesamte Sitzung wird widerrufen (`reuse`).
- `401` mit `code: SESSION_REFRESH_INVALID` (und gelöschtem Cookie), wenn das Token unbekannt, abgelaufen, widerrufen oder wiederverwendet ist oder wenn sich das Konto nicht mehr anmelden darf: gelöschter oder gesperrter Benutzer, anderer Mandant, geänderte Token-Version, Passwort-Sitzung nach einem Wechsel zu SAML (oder umgekehrt).
- Sitzungen verlängern sich bei jedem Refresh um `SESSION_IDLE_TTL` (Standard 7 Tage) und enden spätestens `SESSION_ABSOLUTE_TTL` (Standard 30 Tage) nach der Anmeldung.

**Was Sitzungen beendet**

| Ereignis                                                                                                 | Refresh-Sitzungen + Access-Tokens | Sitzungen von Identity-Apps | Persönliche Zugriffstoken |
| -------------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------- | ------------------------- |
| Abmelden (`POST /api/auth/logout`)                                                                       | nur die aktuelle Sitzung          | bleiben                     | bleiben                   |
| Überall abmelden (`invalidateAllSessions: true`)                                                         | alle                              | alle                        | alle widerrufen           |
| Zurücksetzen des Passworts, Sperre durch Administratoren                                                 | alle                              | alle                        | alle widerrufen           |
| Passwortänderung (selbst oder durch einen Administrator)                                                 | alle (aktuelle neu ausgestellt)   | alle                        | bleiben                   |
| Änderung von Authenticator / E-Mail-2FA, Zurücksetzen des Authenticators durch Administratoren           | alle (aktuelle neu ausgestellt)   | bleiben                     | bleiben                   |
| Sicherheitsschlüssel hinzugefügt / entfernt, Zurücksetzen der Sicherheitsschlüssel durch Administratoren | alle (aktuelle neu ausgestellt)   | bleiben                     | bleiben                   |

Access-Tokens enthalten `sid`: Sobald eine Sitzung widerrufen ist, werden ihre Access-Tokens bei HTTP sofort abgelehnt (Abfragen zum Widerruf werden im Prozess bis zu 30 Sekunden gecacht; Widerrufe desselben Prozesses gelten sofort). WebSockets authentifizieren sich einmal beim Handshake; interaktive Sockets werden alle `SOCKET_MACHINE_SESSION_REVALIDATE_MS` (Standard 60 s) erneut geprüft (Benutzer gesperrt oder gelöscht, Token-Version, widerrufene `jti`, widerrufene Sitzung) und bei fehlgeschlagener Prüfung geschlossen. Sie werden **nicht** allein deshalb geschlossen, weil das 15-Minuten-Access-Token abgelaufen ist; die Konsolen verbinden sich mit einem neuen Token erneut.

**Konfiguration**

| Variable                   | Standard                    | Beschreibung                                                                                                                                               |
| -------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET`               | (erforderlich)              | HS256-Schlüssel; außerhalb von Tests mindestens 32 Zeichen                                                                                                 |
| `JWT_ISSUER`               | `forepath`                  | `iss` der von der App signierten JWTs (signiert und erforderlich)                                                                                          |
| `JWT_AUDIENCE`             | `agenstra`                  | `aud` der von der App signierten JWTs (signiert und erforderlich). Produkte, die sich ein `JWT_SECRET` teilen, müssen unterschiedliche Audiences verwenden |
| `CSRF_SECRET`              | abgeleitet aus `JWT_SECRET` | Schlüssel der CSRF-Tokens der Sitzung (mindestens 32 Zeichen, wenn gesetzt)                                                                                |
| `SESSION_IDLE_TTL`         | `7d`                        | Gleitende Lebensdauer der Sitzung (Sekunden oder `s` / `m` / `h` / `d`)                                                                                    |
| `SESSION_ABSOLUTE_TTL`     | `30d`                       | Maximale Lebensdauer der Sitzung ab der Anmeldung                                                                                                          |
| `SESSION_COOKIE_SAMESITE`  | `Strict`                    | `Strict`, `Lax` oder `None` (Cross-Site-Bereitstellungen; erfordert HTTPS)                                                                                 |
| `APP_SESSION_ABSOLUTE_TTL` | `90d`                       | Maximale Lebensdauer einer Sitzung einer Identity-App ab ihrem Code-Austausch; Refreshes verlängern sie nie                                                |

Tokens, die vor diesem Sitzungsmodell ausgestellt wurden (7-Tage-JWTs ohne `iss` / `aud`), werden nach dem Upgrade abgelehnt; Benutzer melden sich einmal neu an.

### Konsolensitzung im Browser

Gilt für die Modi **users** und **saml** (Konsole und Desktop-Konsole):

- **Access-Token nur im Speicher**: Das kurzlebige Access-JWT (`expires_in`, 15 Minuten) liegt im Speicher der Seite. Es wird nie in `localStorage` / `sessionStorage` geschrieben; Tokens, die ältere Versionen dort hinterlassen haben, werden beim Start gelöscht
- **Refresh-Token**: ein `HttpOnly`-Cookie auf dem API-Host, das Skripte nicht lesen können. Anmeldung, SAML-Code-Austausch, Passwortänderung, TOTP bestätigen / deaktivieren und Abmeldung werden mit Credentials gesendet, damit die API es setzen oder löschen kann. Die Desktop-Konsolen können kein Cross-Site-Cookie halten: Sie senden `X-Session-Transport: body`, erhalten `refresh_token` in der Antwort und halten es über das Electron-Preload in einem vom Betriebssystem geschützten Speicher
- **Cross-Site-API**: Browser senden das `SameSite`-Refresh-Cookie nur, wenn Konsole und API Same-Site sind (gleiches Schema und gleiche registrierbare Domain, z. B. `console.example.com` und `api.example.com` oder `localhost:4100` und `localhost:3100`). Ist die konfigurierte API Cross-Site (andere registrierbare Domain, anderes Schema oder die lokalen Konsolen-Container, die `http://host.docker.internal:3100` von `http://localhost:4100` aus aufrufen), verwendet die Konsole stattdessen den Body-Transport und hält das Refresh-Token pro Tab in `sessionStorage` (`fp-session-refresh`): Beim Neuladen dieses Tabs bleibt die Anmeldung bestehen, neue Tabs melden sich erneut an. Anders als das Cookie können Skripte auf der Seite dieses Token lesen; Same-Site-Hosting ist daher die empfohlene Topologie. Duplizierte Tabs übergeben rotierte Refresh-Tokens über den `BroadcastChannel`
- **CSRF-Token**: wird als `csrf_token` zurückgegeben und in `localStorage` (`fp-session-csrf`) gehalten. Für sich allein ist es kein Nachweis (es funktioniert nur zusammen mit dem `HttpOnly`-Cookie), aber neue Tabs und Neuladevorgänge benötigen es, um die Sitzung zu erneuern. Es wird als `X-CSRF-Token` bei `POST /api/auth/refresh` und bei der Abmeldung gesendet
- **Refresh**: Etwa 30 Sekunden vor Ablauf des Access-Tokens ruft die nächste Anfrage bzw. der nächste Socket-(Re-)Connect einmal pro Tab `POST /api/auth/refresh` auf. Tabs serialisieren Refreshes mit einem Web Lock und teilen neue Access-Tokens über einen `BroadcastChannel`, damit nicht alle gleichzeitig erneuern. Nach einem Neuladen stellt ein Refresh die Sitzung aus dem Cookie wieder her (nur wenn ein CSRF-Token auf eine Sitzung hinweist)
- **Sitzungsende**: `401 SESSION_REFRESH_INVALID` (abgelaufenes, widerrufenes oder wiederverwendetes Refresh-Token) oder `403 CSRF_INVALID` beendet die Sitzung in jedem Tab und kehrt zur Anmeldeseite zurück. Eine Abmeldung in einem Tab meldet auch die anderen Tabs ab
- **2FA bei der Anmeldung**: Solange der zweite Faktor aussteht, bleibt das Passwort nur im Speicher; nach einem Neuladen meldet sich der Benutzer erneut an
- **Step-up**: Das Anlegen eines persönlichen Zugriffstokens verlangt das aktuelle Passwort und, wenn 2FA für die Anmeldung eingerichtet ist, einen aktuellen Code oder Sicherheitsschlüssel. Das Deaktivieren der Authenticator-App erfordert das aktuelle Passwort und einen Code. Das Hinzufügen eines Sicherheitsschlüssels (wenn ein starker Faktor vorhanden ist) oder das Entfernen eines Schlüssels erfordert das aktuelle Passwort und einen aktuellen zweiten Faktor. Im Modus saml antwortet die API mit `401 STEP_UP_REQUIRED`, wenn die Sitzung älter als 10 Minuten ist, und die Konsole bietet eine erneute Anmeldung an

### E-Mail-Bestätigung

- 6-stellige alphanumerische Bestätigungscodes
- Codes verfallen nach der Verwendung
- Verhindert die unbefugte Anlage von Konten

### Schutz vor Brute-Force-Angriffen

Zusätzlich zu den Rate Limits pro Adresse (Anmeldung, Refresh, Registrierung, E-Mail-Bestätigung, Anforderung und Durchführung des Passwort-Resets sind pro Client-Adresse begrenzt) hat jedes Konto eigene Fehlerzähler:

- Passwort-Anmeldung (und die Prüfungen des aktuellen Passworts bei authentifizierten Aktionen), zweiter Faktor (TOTP- und E-Mail-Codes, Assertions von Sicherheitsschlüsseln), Reset-Codes für Passwörter und Bestätigungscodes für E-Mail-Adressen sperren jeweils nach 5 aufeinanderfolgenden Fehlversuchen: 1 Minute, dann 2, 4, … Minuten, höchstens 1 Stunde. Ein Erfolg setzt den Zähler zurück; ein Zurücksetzen des Passworts setzt auch den Passwortzähler zurück. Während der Sperre antwortet die API mit `429` mit `code: AUTH_THROTTLED` und `retryAfterSeconds`, ohne den Nachweis zu prüfen
- Unbekannte Konten, falsche Passwörter und externe (OIDC / SAML) Konten antworten alle nach demselben bcrypt-Aufwand mit `Invalid email or password`; gesperrte und unbestätigte Konten werden erst nach einem korrekten Passwort gemeldet. Anforderungen zum Zurücksetzen des Passworts antworten für jede Adresse gleich und kosten denselben Hash-Aufwand. Die Registrierung antwortet bei einer bestehenden E-Mail-Adresse weiterhin mit `409` (die Konsole ist darauf angewiesen)
- E-Mails zum Zurücksetzen des Passworts und für den zweiten Faktor: höchstens eine pro Minute und fünf pro Stunde und Konto; innerhalb der Begrenzung wird nichts Neues gesendet, und der zuvor gesendete Code bleibt gültig
- Authenticator-Codes sind nur einmal verwendbar: Der Zeitschritt des zuletzt akzeptierten Codes wird gespeichert, und derselbe oder ein älterer Schritt wird abgelehnt
- Bestätigungscodes für E-Mail-Adressen verfallen nach 24 Stunden
- Passwörter sind auf 128 Zeichen begrenzt

### Sicherheitsschlüssel und Passkeys (WebAuthn)

Der Modus „users“ bietet drei zweite Faktoren: E-Mail-Codes, eine Authenticator-App (TOTP) und **Sicherheitsschlüssel / Passkeys** über den WebAuthn-Standard: Hardware-Schlüssel (USB, NFC, Bluetooth), Plattform-Authenticators wie Windows Hello und Touch ID sowie synchronisierte Passkeys.

- **Angebotene Faktoren**: die starken Faktoren, die das Konto eingerichtet hat, zuerst Sicherheitsschlüssel, dann die Authenticator-App. Der Benutzer kann auf dem Bestätigungsbildschirm zwischen ihnen wechseln. E-Mail-Codes werden wie bisher nur verwendet, wenn kein starker Faktor eingerichtet ist (standardmäßig erzwungen oder freiwillig aktiviert); Backup-Codes werden zuletzt angeboten (siehe [Backup-Codes](#backup-codes))
- **Mehrere Schlüssel**: bis zu 10 benannte Credentials pro Konto (Sicherheitseinstellungen: hinzufügen, umbenennen, entfernen; Geräteart und letzte Verwendung werden angezeigt)
- **Hinzufügen** erfordert das aktuelle Passwort und, wenn das Konto bereits einen starken Faktor hat, einen aktuellen zweiten Faktor; der Browser erstellt dann das Credential (es wird keine Attestation angefordert). **Entfernen** erfordert das aktuelle Passwort und einen aktuellen zweiten Faktor. Beides beendet die anderen Sitzungen des Benutzers und stellt die aktuelle neu aus
- **Anmeldung und Step-up**: `POST /api/auth/login` (sowie PAT-Step-ups und App-Autorisierung) ohne Nachweis antwortet mit `401 LOGIN_2FA_REQUIRED` mit `method` (bevorzugt), `methods` und `webauthn` (Request-Optionen für `navigator.credentials.get()`). Der Client antwortet mit `method: "webauthn"` und `webauthn` (der `AuthenticationResponseJSON` des Browsers) oder mit `method: "totp"` und `code`. Ein bloßer `code` ohne `method` wird weiterhin akzeptiert (Authenticator-App, wenn eingerichtet, sonst E-Mail)
- **Challenges** sind zufällig, nur einmal verwendbar, an den Benutzer und den Zweck (Anmeldung, Step-up, App-Autorisierung, Registrierung) gebunden und verfallen nach 5 Minuten; gespeichert wird nur ihr SHA-256-Hash. Request-Optionen werden erst ausgegeben, nachdem das Passwort geprüft wurde
- **Prüfung**: Origin (`WEBAUTHN_ORIGINS`, Standard `CORS_ORIGIN`) und RP-ID (`WEBAUTHN_RP_ID`, standardmäßig der Hostname des ersten nutzbaren Origins) müssen übereinstimmen; das Credential muss zum Konto gehören; der Signaturzähler wird per Compare-and-Set erhöht, ein rückläufiger Zähler wird abgelehnt (geklonter Authenticator). Fehlschläge zählen zur Sperre des zweiten Faktors
- **Origins**: Nur `https://`-Origins und `http://localhost` (Entwicklung) können WebAuthn nutzen; Origins mit IP-Adresse können keine Relying Party sein. Konsolen auf mehreren Subdomains teilen sich Credentials, wenn `WEBAUTHN_RP_ID` auf die gemeinsame übergeordnete Domain gesetzt ist
- **Desktop-Apps**: Die Desktop-Konsolen liefern die Oberfläche von `http://127.0.0.1:<port>` aus, das keine Relying Party sein kann; Sicherheitsschlüssel funktionieren daher nur im Web. Die Desktop-Apps verwenden den anderen starken Faktor des Kontos; Konten, deren einziger starker Faktor ein Sicherheitsschlüssel ist, werden in den Sicherheitseinstellungen gewarnt und melden sich über die Web-Konsole an
- **Nicht konfiguriert**: Ohne nutzbaren Origin meldet die API `webauthnAvailable: false` und bietet keine Einrichtung an. Konten, deren einziger starker Faktor ein Sicherheitsschlüssel ist, erhalten dann bei der Anmeldung `503`, statt auf E-Mail-Codes auszuweichen
- **Externe Identity Provider** (OIDC / SAML): kein lokaler zweiter Faktor, wie bei der Authenticator-App; die MFA liegt beim Identity Provider
- **Zurücksetzen durch Administratoren**: `DELETE /api/users/:id/2fa/webauthn` entfernt alle Sicherheitsschlüssel des Benutzers (Manager: nur bei normalen Benutzern), beendet die Sitzungen des Benutzers und veröffentlicht `user.updated` mit `changed: ["webauthn_reset"]`

### Backup-Codes

Einmal verwendbare **Backup-Codes** melden den Benutzer an (und bestätigen Step-ups), wenn der andere zweite Faktor nicht zur Hand ist, z. B. bei einem verlorenen Telefon oder bei einem Konto mit ausschließlich Sicherheitsschlüssel in einer Desktop-App.

- **Codes**: 10 Codes im Format `XXXXX-XXXXX` (eindeutiges Alphabet ohne `0`/`O`, `1`/`I`), nur als gesalzene scrypt-Hashes gespeichert. Jeder Code funktioniert einmal; neu erstellte Codes ersetzen alle früheren
- **Wo**: als letzte Methode (`backup_code`) überall dort angeboten, wo ein zweiter Faktor abgefragt wird (Anmeldung, Step-ups für persönliche Zugriffstoken, Hinzufügen / Entfernen von Sicherheitsschlüsseln, App-Autorisierung, Rotieren der Codes), solange das Konto einen zweiten Faktor und unbenutzte Codes hat. Senden Sie `method: "backup_code"` mit `code` (ein bloßer 10-stelliger `code` wird ebenfalls erkannt). Falsche Codes zählen zur Sperre des zweiten Faktors
- **Erstellen / rotieren** (`POST /api/auth/2fa/backup-codes`): erfordert das aktuelle Passwort und einen aktuellen zweiten Faktor (andernfalls `401 STEP_UP_REQUIRED` / `STEP_UP_2FA_REQUIRED`). Die Antwort enthält die Codes einmalig; die Konsole zeigt sie mit Kopieren und Herunterladen an und speichert sie nirgends
- **Erzwungene 2FA**: Der 2FA-Status meldet `backupCodesSetupRequired`, bis der Benutzer Codes hat. Nach jeder Anmeldung ohne Codes öffnet die Konsole die Seite für Backup-Codes (sobald die reguläre Seite nach der Anmeldung feststeht, die das Rücksprungziel bleibt). Dort erstellt der Benutzer die Codes ohne weiteren Nachweis (nur bei einer Sitzung, die jünger als 10 Minuten ist, und nur, wenn das Konto noch keine Codes hat) oder überspringt den Schritt vorerst und nimmt das Risiko in Kauf; in den Sicherheitseinstellungen lassen sich die Codes jederzeit erstellen
- **Sicherheitseinstellungen**: Anzahl verbleibender Codes (Warnung bei 2 oder weniger), neue Codes nach der Identitätsbestätigung erstellen
- **Benachrichtigungen**: eine Sicherheits-E-Mail, wenn ein Code verwendet wurde (mit der Anzahl verbleibender Codes) und wenn die Codes ersetzt wurden. Kein Webhook-Ereignis
- **Sicherheitsschlüssel ohne WebAuthn-Konfiguration**: Konten, deren einziger starker Faktor ein Sicherheitsschlüssel ist, können sich weiterhin mit einem Backup-Code anmelden (nie mit E-Mail-Codes)

### Step-up für persönliche Zugriffstoken

Das Anlegen eines persönlichen Zugriffstokens oder das Hinzufügen von Scopes erfordert einen frischen Nachweis des Benutzers:

- Modus **users**: `currentPassword` im Request-Body (fehlt es: `401 STEP_UP_REQUIRED`), plus der zweite Faktor, wenn das Konto einen hat: `code` (mit `method: totp|email`) oder `webauthn` (mit `method: webauthn`). Ohne ihn antwortet die API mit `401 STEP_UP_2FA_REQUIRED` mit `method`, `methods` und, bei Sicherheitsschlüsseln, `webauthn`-Request-Optionen (ein E-Mail-Code wird wie bei der Anmeldung gesendet); ein falscher Nachweis wird mit `401 STEP_UP_2FA_INVALID` und neuen Optionen beantwortet
- Modus **saml**: Die Anmeldung der aktuellen Sitzung muss jünger als 10 Minuten sein, andernfalls `401 STEP_UP_REQUIRED` (`method: reauthenticate`): Melden Sie sich erneut an
- Modus **oidc**: kein lokaler Step-up (die erneute Authentifizierung liegt beim Identity Provider)

Das Deaktivieren des Authenticators erfordert den aktuellen Code und das aktuelle Passwort; das Deaktivieren der E-Mail-2FA erfordert das aktuelle Passwort.

### Rate Limiting

- Alle Endpunkte haben ein Rate Limit
- Verhindert Brute-Force-Angriffe
- Konfigurierbare Grenzen pro Endpunkt

## API-Endpunkte

### Authentifizierungsendpunkte (öffentlich)

- `POST /api/auth/login` - Anmeldung mit E-Mail-Adresse/Passwort (Konsole; PATs werden abgelehnt)
- `POST /api/auth/token` - Persönliches Zugriffstoken gegen ein Maschinen-JWT (`amr: pat`) tauschen
- `POST /api/auth/register` - Neuen Benutzer registrieren (liefert 503, wenn `DISABLE_SIGNUP=true`)
- `POST /api/auth/confirm-email` - E-Mail-Adresse mit 6-stelligem Code bestätigen
- `POST /api/auth/request-password-reset` - Zurücksetzen des Passworts anfordern
- `POST /api/auth/reset-password` - Passwort mit Code zurücksetzen
- `POST /api/auth/change-password` - Passwort ändern (authentifiziert; stellt die Sitzung neu aus)
- `POST /api/auth/refresh` - Refresh-Token rotieren, neues Access-Token (Authentifizierung users und saml; Cookie + `X-CSRF-Token` oder Body-Transport)
- `GET /api/auth/2fa` - Status des zweiten Faktors (`methods`, `totpEnabled`, `webauthnEnabled`, `webauthnAvailable`, `backupCodesRemaining`, `backupCodesSetupRequired`, …; Passwort-Sitzung)
- `POST /api/auth/2fa/backup-codes` - Backup-Codes erstellen oder rotieren (einmalig zurückgegeben; `currentPassword` und ein zweiter Faktor, außer bei den ersten Codes direkt nach der Anmeldung)
- `GET /api/auth/2fa/webauthn/credentials` - Eigene Sicherheitsschlüssel auflisten (Passwort-Sitzung)
- `POST /api/auth/2fa/webauthn/registration/options` - Erstellungsoptionen für einen neuen Sicherheitsschlüssel (`currentPassword`, plus der zweite Faktor, wenn ein starker vorhanden ist; Passwort-Sitzung)
- `POST /api/auth/2fa/webauthn/registration` - Neuen Sicherheitsschlüssel speichern (`name`, `response`; stellt die Sitzung neu aus)
- `PATCH /api/auth/2fa/webauthn/credentials/:id` - Sicherheitsschlüssel umbenennen
- `DELETE /api/auth/2fa/webauthn/credentials/:id` - Sicherheitsschlüssel entfernen (`currentPassword` und ein zweiter Faktor; stellt die Sitzung neu aus)
- `POST /api/auth/logout` - Abmelden: widerruft die aktuelle Sitzung und löscht das Refresh-Cookie; `invalidateAllSessions: true` beendet jede Sitzung, jede App-Sitzung und jedes PAT (Authentifizierung users und saml)

### SAML-Endpunkte (öffentlich, nur Modus saml)

- `GET /api/auth/saml/login` - Anmeldung starten (`code_challenge`, `redirect`); leitet an den IdP weiter
- `POST /api/auth/saml/acs` - Assertion Consumer Service; leitet mit einem Einmal-Code an den Callback der Konsole weiter
- `POST /api/auth/saml/token` - `{ code, codeVerifier }` gegen eine Sitzung einlösen (dieselbe Antwort und derselbe Refresh-Transport wie bei der Anmeldung)
- `GET /api/auth/saml/metadata` - SP-Metadaten als XML

### Endpunkte für persönliche Zugriffstoken (Passwort-Sitzung)

- `GET /api/auth/token-scopes` - Für den aktuellen Benutzer gewährbare Scopes
- `GET /api/auth/tokens` - Eigene Tokens auflisten
- `POST /api/auth/tokens` - Token anlegen (Klartext wird einmal zurückgegeben; Step-up erforderlich)
- `PATCH /api/auth/tokens/:id` - Name und Scopes des eigenen Tokens ändern (Secret unverändert; das Hinzufügen von Scopes erfordert einen Step-up)
- `DELETE /api/auth/tokens/:id` - Eigenes Token widerrufen
- `GET /api/users/:userId/tokens` - Tokens eines Benutzers auflisten (Administrator)
- `DELETE /api/users/:userId/tokens/:tokenId` - Token eines Benutzers widerrufen (Administrator)

### App-Endpunkte

| Methode  | Pfad                         | Authentifizierung                  | Zweck                                                      |
| -------- | ---------------------------- | ---------------------------------- | ---------------------------------------------------------- |
| `POST`   | `/auth/apps/token`           | Öffentlich (App-ID + Secret)       | Code / Refresh-Token gegen Access-Token tauschen           |
| `GET`    | `/auth/apps/authorize`       | Interaktive Sitzung                | Daten für die Freigabeseite                                |
| `POST`   | `/auth/apps/authorize`       | Interaktive Sitzung (+ 2FA)        | Zustimmen oder ablehnen; liefert die Weiterleitung zur App |
| `GET`    | `/auth/apps/grants`          | Interaktive Sitzung                | Eigene autorisierte Apps                                   |
| `DELETE` | `/auth/apps/grants/:grantId` | Interaktive Sitzung                | Eigene Autorisierung widerrufen                            |
| `GET`    | `/apps`                      | Administrator, interaktive Sitzung | Apps auflisten                                             |
| `POST`   | `/apps`                      | Administrator, interaktive Sitzung | App anlegen (Secret wird einmal zurückgegeben)             |
| `PATCH`  | `/apps/:id`                  | Administrator, interaktive Sitzung | App ändern                                                 |
| `DELETE` | `/apps/:id`                  | Administrator, interaktive Sitzung | App mit allen Autorisierungen löschen                      |
| `POST`   | `/apps/:id/secret`           | Administrator, interaktive Sitzung | Secret neu erzeugen (wird einmal zurückgegeben)            |
| `GET`    | `/apps/:id/grants`           | Administrator, interaktive Sitzung | Autorisierungen der Benutzer auflisten                     |
| `DELETE` | `/apps/:id/grants`           | Administrator, interaktive Sitzung | Alle Autorisierungen widerrufen                            |
| `DELETE` | `/apps/:id/grants/:grantId`  | Administrator, interaktive Sitzung | Eine Autorisierung widerrufen                              |

### Endpunkte der Benutzerverwaltung (nur Administratoren)

- `GET /api/users` - Benutzer auflisten
- `POST /api/users` - Benutzer anlegen
- `GET /api/users/:id` - Benutzer abrufen
- `POST /api/users/:id` - Benutzer ändern
- `DELETE /api/users/:id` - Benutzer löschen
- `POST /api/users/:id/lock` - Benutzerkonto sperren
- `POST /api/users/:id/unlock` - Benutzerkonto entsperren
- `POST /api/users/:id/confirm-email` - E-Mail-Adresse des Benutzers ohne Code bestätigen
- `DELETE /api/users/:id/2fa/totp` - Authenticator-App des Benutzers entfernen
- `DELETE /api/users/:id/2fa/webauthn` - Alle Sicherheitsschlüssel und Passkeys des Benutzers entfernen

## Ablaufdiagramm der Authentifizierung

```mermaid
flowchart TB
    subgraph AUTH["Authentifizierungsmethoden"]
        direction TB
        AUTH_METHOD["Umgebungsvariable AUTHENTICATION_METHOD"]
        AUTH_METHOD --> API_KEY["api-key"]
        AUTH_METHOD --> MTLS["mtls"]
        AUTH_METHOD --> OIDC["oidc"]
        AUTH_METHOD --> SAML["saml"]
        AUTH_METHOD --> USERS["users"]
    end

    subgraph API_KEY_FLOW["Ablauf mit API-Schlüssel"]
        API_KEY --> AK1["STATIC_API_KEY erforderlich"]
        AK1 --> AK2["Authorization: Bearer &lt;key&gt; oder ApiKey &lt;key&gt;"]
        AK2 --> AK3["Immer Administratorrechte"]
    end

    subgraph MTLS_FLOW["Ablauf mit mTLS"]
        MTLS --> MT1["MTLS_CA_CERT erforderlich"]
        MT1 --> MT2["TLS-Client-Zertifikat oder Authorization: Certificate &lt;assertion&gt;"]
        MT2 --> AK3
    end

    subgraph OIDC_FLOW["Ablauf mit OIDC"]
        OIDC --> KC1["Access-Token geprüft (JWKS / Introspection)"]
        KC1 --> KC2["Identität mit Tabelle users verknüpft"]
        KC2 --> KC3["Erster Benutzer = Administrator, übrige = Benutzer"]
    end

    subgraph SAML_FLOW["Ablauf mit SAML"]
        SAML --> SF1["Signierte Assertion an /api/auth/saml/acs"]
        SF1 --> SF2["Einmal-Code + PKCE-Austausch"]
        SF2 --> SF3["Sitzungs-JWT (amr: saml)"]
        SF1 --> KC2
    end

    subgraph USERS_FLOW["Ablauf mit Benutzerkonten (integriert)"]
        USERS --> UF1["JWT-basierte Authentifizierung"]
        UF1 --> UF2["Registrieren / Anmelden / E-Mail bestätigen"]
        UF2 --> UF2a["DISABLE_SIGNUP: Registrierung liefert 503"]
        UF2 --> UF3["Passwort-Reset (6-stelliger alphanumerischer Code per E-Mail)"]
        UF3 --> UF4["Erster Benutzer = Administrator, übrige = Benutzer"]
        UF4 --> UF5["CRUD für Benutzer durch Administratoren"]
        UF5 --> UF6["Anlage/E-Mail-Änderung durch Administratoren: Bestätigungs-E-Mail wird gesendet"]
        UF5 --> UF7["Administratoren sperren/entsperren Benutzerkonten"]
        UF2 --> UF8["Anmeldung verweigert, wenn das Konto gesperrt ist (locked_at nicht null)"]
    end
```

## Sequenzdiagramm der Registrierung

```mermaid
sequenceDiagram
    participant User as Benutzer
    participant Frontend
    participant Backend
    participant Email as E-Mail

    alt Registrierung aktiviert
        User->>Frontend: Registrieren (E-Mail, Passwort)
        Frontend->>Backend: POST /api/auth/register
        Backend->>Backend: DISABLE_SIGNUP prüfen
        Backend->>Backend: Benutzerkonto anlegen
        alt Erster Benutzer
            Backend->>Backend: Automatisch bestätigen, Admin-Rolle zuweisen
            Backend-->>Frontend: 201 {user, message: "Account created"}
        else Weiterer Benutzer
            Backend->>Backend: 6-stelligen Code erzeugen
            Backend->>Email: Bestätigungscode senden
            Backend-->>Frontend: 201 {user, message: "Check email"}
        end
    else Registrierung deaktiviert
        User->>Frontend: Registrieren (E-Mail, Passwort)
        Frontend->>Backend: POST /api/auth/register
        Backend->>Backend: DISABLE_SIGNUP=true prüfen
        Backend-->>Frontend: 503 Service Unavailable
        Frontend->>User: Fehler anzeigen: "Signup is disabled"
    end
```

## Berechtigungen pro Client

Bei der Authentifizierung mit **users**, **oidc** oder **saml** wird der Zugriff auf Clients über Berechtigungen pro Client gesteuert. Benutzer können Clients mit Rollen (admin/user) zugewiesen werden. In den Modi **api-key** und **mtls** spielen Benutzer keine Rolle, und alle Berechtigungsprüfungen entfallen.

Details zu den Regeln der Zugriffskontrolle und zur Verwaltung der Client-Benutzer finden Sie unter **[Client-Verwaltung](./client-management.md#berechtigungen-pro-client)**.

## Migration von `keycloak`

Die Methode `keycloak` wurde durch die Provider-unabhängige Methode `oidc` ersetzt (Keycloak bleibt ein unterstützter Identity Provider für OIDC und SAML). `AUTHENTICATION_METHOD=keycloak` führt jetzt beim Start zu einem Fehler.

| Vorher                                                         | Nachher                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `AUTHENTICATION_METHOD=keycloak`                               | `AUTHENTICATION_METHOD=oidc`                                                         |
| `KEYCLOAK_AUTH_SERVER_URL` + `KEYCLOAK_REALM`                  | `OIDC_ISSUER=<KEYCLOAK_AUTH_SERVER_URL>/realms/<realm>`                              |
| `KEYCLOAK_CLIENT_ID` / `KEYCLOAK_CLIENT_SECRET`                | `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET`                                              |
| `KEYCLOAK_TOKEN_VALIDATION`                                    | `OIDC_TOKEN_VALIDATION` (`ONLINE` / `OFFLINE`; `NONE` wurde entfernt)                |
| `KEYCLOAK_SERVER_URL`                                          | entfernt (verwenden Sie `OIDC_DISCOVERY_URL`, wenn die API eine andere URL benötigt) |
| Konsole `{ type: 'keycloak', authServerUrl, realm, clientId }` | `{ type: 'oidc', issuer, clientId }`                                                 |

Datenbankmigrationen benennen `users.keycloak_sub` in `external_subject` mit `external_provider = 'oidc'` um, sodass verknüpfte Benutzer ihre Konten behalten (der Keycloak-`sub` bleibt unverändert).

Clients vom Controller zum Agent Manager: Der Authentifizierungstyp `keycloak` wird zu `oidc`, `keycloak_client_id` / `keycloak_client_secret` werden zu `oidc_client_id` / `oidc_client_secret`, und der Realm pro Client wird nur dann in `oidc_issuer` (`<KEYCLOAK_AUTH_SERVER_URL>/realms/<realm>`) übernommen, wenn `KEYCLOAK_AUTH_SERVER_URL` während der Migration noch gesetzt ist; andernfalls bleibt `oidc_issuer` leer, und es gilt das `OIDC_ISSUER` des Controllers. Agent Manager, die bisher implizit im Keycloak-Modus liefen, benötigen `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (und idealerweise `OIDC_AUTHORIZED_PARTIES`). Migrierte Issuer, die `OIDC_ISSUER` entsprechen (sofern während der Migration gesetzt), werden als NULL gespeichert und folgen `OIDC_ISSUER`; andere interne Issuer-URLs müssen in `OIDC_TRUSTED_CLIENT_ISSUERS` aufgeführt sein, sonst gilt für sie die SSRF-Richtlinie für Client-Endpunkte (öffentliche Adressen, Erlaubnisliste, HTTPS in Produktion).

## Weiterführende Dokumentation

- **[Umgebungskonfiguration](../deployment/environment-configuration.md)** Referenz der Umgebungsvariablen
- **[Sicherheit (Akzeptierte Risiken)](../security/accepted-risks.md)** **AR-003** (implizite Ermittlung der Authentifizierungsmethode, wenn `AUTHENTICATION_METHOD` nicht gesetzt ist)
- **[Sicherheit (Betriebliche Härtung)](../security/operational-hardening.md)** Verhalten des Backends bei der Ermittlung der Authentifizierung
- **[Client-Verwaltung](./client-management.md)** Berechtigungen pro Client und Benutzerverwaltung
- **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)** Implementierung der Authentifizierung im Backend
- **[Anwendung Frontend Agent Console](../applications/frontend-agent-console.md)** Authentifizierungsoberfläche im Frontend

---

_Detaillierte API-Spezifikationen finden Sie in der unten verlinkten Dokumentation zu Anwendungen und zur API-Referenz._
