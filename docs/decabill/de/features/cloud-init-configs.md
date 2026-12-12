<!-- nav: Cloud-Init-Konfigurationen -->

# CloudInit-Konfigurationen

Von Administratoren verwaltete CloudInit-Vorlagen für die Serviceart `custom` bei Tarifen mit aktivierter Bereitstellung.

## Mandantenfähigkeit

CloudInit-Konfigurationen gelten pro Mandant und folgen demselben Muster wie [Servicetypen](./service-types-and-plans.md):

- Jede Zeile speichert `tenant_id` mit einem Unique-Constraint auf `(tenant_id, key)`.
- Alle Repository-Abfragen filtern über `getRequiredTenantId()` nach dem Mandanten der Anfrage aus dem Header `X-Tenant`.
- Die Admin-Endpoints zum Auflisten, Anlegen, Aktualisieren und Löschen greifen nur auf Konfigurationen des aktuellen Mandanten zu.
- `GET /service-plans/{id}/cloud-init-configs/{configId}/order-fields` liefert 404, wenn die Konfiguration nicht zum Tarif gehört oder einem anderen Mandanten zugeordnet ist.
- Benutzerdefinierte Tarife müssen auf eine Konfigurations-ID verweisen, die im selben Mandanten existiert und aktiv ist. Die Prüfung erfolgt beim Speichern des Tarifs durch Administratoren und erneut bei der Bestellung bzw. Bereitstellung.

Die Billing Console sendet bei jedem API-Aufruf den Header `X-Tenant` aus `billing.tenantId`. Siehe [Mandantenfähigkeit](./multi-tenancy.md).

## Übersicht

Mit CloudInit-Konfigurationen definieren Betreiber wiederverwendbare Bereitstellungsvorlagen, ohne ein neues Produkt-Bundle ausliefern zu müssen. Jede Vorlage unterstützt drei Bereitstellungsmodi:

| Modus                | Beschreibung                                                                  |
| -------------------- | ----------------------------------------------------------------------------- |
| `simple`             | Einzelnes Docker-Image mit generierter Compose-Datei (Standard)               |
| `compose-template`   | Eigenes Docker-Compose-YAML mit Ersetzung von Platzhaltern                    |
| `user-data-template` | Vollständiges cloud-init-User-Data-Bash-Skript mit Ersetzung von Platzhaltern |

Vorlagen legen außerdem Host-Pfade, die Port-Zuordnung und eine geordnete Liste von Umgebungsvariablen fest. Tarife verweisen per ID auf eine Vorlage, wenn `providerConfigDefaults.service` auf `custom` gesetzt ist.

Der Billing Manager führt bei der Bestellung die Kundeneingaben mit den verschlüsselten Admin-Standardwerten zusammen und erzeugt die cloud-init-User-Data passend zum gewählten Bereitstellungsmodus.

## Vorlagen-Platzhalter

Compose- und User-Data-Vorlagen unterstützen Platzhalter aus einer Erlaubnisliste:

| Platzhalter          | Wert                                                                    |
| -------------------- | ----------------------------------------------------------------------- |
| `{{HOSTNAME}}`       | Kurzname des bereitgestellten Hosts                                     |
| `{{FQDN}}`           | FQDN des Hosts                                                          |
| `{{WORK_DIR}}`       | Arbeitsverzeichnis der Anwendung                                        |
| `{{SSH_PUBLIC_KEY}}` | Öffentlicher SSH-Schlüssel aus der Bestellkonfiguration                 |
| `{{DOCKER_IMAGE}}`   | Konfiguriertes Docker-Image (Modi „simple“ und „compose“)               |
| `{{CONTAINER_PORT}}` | Container-Port                                                          |
| `{{HOST_PORT}}`      | Host-Port                                                               |
| `{{env.VAR_KEY}}`    | Aufgelöste Umgebungsvariable (muss in der Konfiguration definiert sein) |

Unbekannte Platzhalter werden beim Speichern einer Vorlage abgelehnt.

## Umgebungsvariablen

Jede Variable speichert ihre Metadaten als einfaches jsonb in der Konfigurationszeile:

| Feld                        | Zweck                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| `key`                       | Name der Umgebungsvariable, die in den Container eingefügt wird                                         |
| `label`                     | Bezeichnung für Kunden im Bestellformular                                                               |
| `description`               | Optionaler Hilfetext                                                                                    |
| `showInOrderForm`           | Bei true erscheint die Variable im Bestelldialog für Kunden                                             |
| `hasDefault`                | Bei true existiert ein Admin-Standardwert (der Wert selbst wird in Listenantworten nicht zurückgegeben) |
| `useRandomDefault`          | Bei true wird bei der Bestellung statt eines statischen Standardwerts ein passwortartiger Wert erzeugt  |
| `randomDefaultLength`       | Mindestens 21; wird verwendet, wenn `useRandomDefault` true ist                                         |
| `randomDefaultSpecialChars` | Sonderzeichen in generierte Zufallswerte aufnehmen                                                      |

Standardwerte liegen in einer separaten verschlüsselten Spalte (`env_default_values`) und nutzen denselben AES-256-GCM-Transformer wie andere Billing-Secrets. Der Admin-Abruf per ID sowie die Antworten auf Anlegen und Aktualisieren enthalten die entschlüsselten Standardwerte für die Bearbeitung. Listenantworten liefern nur Metadaten.

Ist `useRandomDefault` für eine Variable aktiviert, entfällt das Eingabefeld für den statischen Standardwert. Stattdessen wird bei der Bestellung bzw. Bereitstellung ein passwortartiger Wert erzeugt (Mindestlänge 21, optional mit Sonderzeichen).

## Tabs in den Servicedetails

CloudInit-Konfigurationen können Tabs auf der Seite mit den Servicedetails für bereitgestellte `custom`-Positionen beisteuern (gleiches Erweiterungsmodell wie bei Addons und integrierten Stacks; siehe [Servicedetails](./service-details.md)):

1. **Deklarativ**: `serviceTabs` als jsonb in der Konfiguration (`id`, `label`, `order`). Die Werte werden als Slugs in Kleinbuchstaben validiert; `details` ist reserviert. Sie werden in den Admin-Antworten der CloudInit-API zurückgegeben und mit `source: cloud-init` sowie `moduleKey` (gesetzt auf den `key` der Konfiguration) in die `tabs` der Positionsdetails übernommen.
2. **Code-Module**: `DYNAMIC_CLOUD_INIT_MODULES`-Pakete, die `CloudInitConfigModule` implementieren (`key` muss dem Schlüssel der Konfiguration entsprechen), können `serviceTabs` mit optionalen `isVisible`-Hooks deklarieren, dazu optional `jobs`, `migrations` und `nestModule`-HTTP (nur Code-Module; deklaratives jsonb kann keine Funktionen enthalten). Siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md).

Frontend-Komponenten registrieren sich weiterhin über die Tab-ID in `SERVICE_DETAIL_TAB_REGISTRY`.

## Produktstandards im Tarif

Der Tarifeditor der Billing Console zeigt **Standardkonfiguration Anbieter** für die grundlegenden Serverfelder (`serverType`, Standort, `firewallId`). Einstellungen integrierter Stacks und tarifbezogene Überschreibungen von CloudInit-Umgebungsvariablen erscheinen unter **Produktstandards** nur, wenn die gewählten Kundenoptionen sie erfordern.

## Admin-API

| Methode | Pfad                                    | Auth  | Zweck                                                                    |
| ------- | --------------------------------------- | ----- | ------------------------------------------------------------------------ |
| GET     | `/cloud-init-configs`                   | Admin | Konfigurationen auflisten (Standardwerte maskiert)                       |
| POST    | `/cloud-init-configs`                   | Admin | Konfiguration anlegen                                                    |
| GET     | `/cloud-init-configs/{id}`              | Admin | Konfiguration mit entschlüsselten Standardwerten abrufen                 |
| POST    | `/cloud-init-configs/{id}`              | Admin | Konfiguration aktualisieren                                              |
| DELETE  | `/cloud-init-configs/{id}`              | Admin | Konfiguration löschen (gesperrt, solange aktive Tarife darauf verweisen) |
| GET     | `/integrated-stacks`                    | Admin | Integrierte Stacks mit ihren Unter-Add-ons auflisten                     |
| PUT     | `/integrated-stacks/{key}/child-addons` | Admin | Unter-Add-ons eines integrierten Stacks ersetzen                         |

Die Bestellfelder für Kunden werden über `GET /service-plans/{planId}/cloud-init-configs/{configId}/order-fields` geladen (tarifbezogen; siehe Bestellablauf für Kunden).

Details zum Schema finden Sie in der [API-Referenz](../api-reference/README.md).

## Unter-Add-ons

CloudInit-Konfigurationen und integrierte Stacks können Katalog-Add-ons als **Unter-Add-ons** enthalten (`childAddonIds`, dazu `mandatoryChildAddonIds` als Teilmenge). Wählt ein Kunde die Bereitstellungsoption, werden Pflicht-Unter-Add-ons immer in die Bestellung aufgenommen (auch wenn der Tarif sie nicht aufführt), optionale Unter-Add-ons sind vorausgewählt, sofern der Tarif sie erlaubt. Unter-Add-ons müssen aktive Katalog-Add-ons sein; zulässig sind höchstens 50 direkte Unter-Add-ons und 5 Verschachtelungsebenen.

- **CloudInit-Konfigurationen:** Die Listen werden mit `POST /cloud-init-configs` und `POST /cloud-init-configs/{id}` gesendet (fehlen beide, bleiben die gespeicherten Listen erhalten). Ein CloudInit-Code-Modul (`DYNAMIC_CLOUD_INIT_MODULES`, zugeordnet über `key`) kann weitere Unter-Add-ons deklarieren; sie werden als `declaredChildAddons` geliefert, zu den gespeicherten hinzugefügt und lassen sich von Admins nicht entfernen.
- **Integrierte Stacks:** Unter-Add-ons sind Mandanteneinstellungen je Stack-Schlüssel (`GET /integrated-stacks`, `PUT /integrated-stacks/{key}/child-addons`, Scope `catalog:admin`, Admins und Manager). Ein externer Stack aus `DYNAMIC_INTEGRATED_STACK_MODULES`, der `childAddons` deklariert, ist schreibgeschützt (`editable: false`).

`GET /service-plans/{id}/order-provisioning-options` liefert jede Option mit ihren wirksamen `childAddons`. Siehe [Add-ons: Unter-Add-ons](./addons.md#unter-add-ons).

## Admin-Oberfläche

Die Seite **Konfigurationen** befindet sich in der Billing Console unter „Administration“, direkt unterhalb von **Anbieter** (`/administration/cloud-init-configs`). Betreiber können dort Vorlagen anlegen, bearbeiten und löschen und Umgebungsvariablen verwalten. Hinzufügen, Umsortieren und Entfernen funktionieren genauso wie bei den Bestell-Highlights der Tarife.

Compose- und User-Data-Vorlagen bearbeiten Sie in Monaco-basierten Code-Editoren (YAML- und Shell-Syntax), die im hellen und dunklen Modus dem Decabill-Bootstrap-Theme folgen.

Standardwerte werden in Passwortfeldern bearbeitet, damit sie in Listenansichten nicht sichtbar sind.

## Verknüpfung mit Tarifen

Tarife können eine oder mehrere Bereitstellungsoptionen anbieten, aus denen Kunden bei der Bestellung wählen. Die Optionen werden in `providerConfigDefaults.provisioningOptions` gespeichert:

```json
{
  "provisioningOptions": [{ "type": "integrated", "service": "agenstra-controller" }, { "type": "integrated", "service": "agenstra-manager" }, { "type": "custom", "cloudInitConfigId": "<uuid-a>" }, { "type": "custom", "cloudInitConfigId": "<uuid-b>" }, { "type": "none" }],
  "serverType": "cx11",
  "region": "fsn1"
}
```

Unterstützt das Provider-Schema Bereitstellungsprodukte, zeigt der Tarifeditor Checkboxen für die integrierten Stacks (Agenstra Controller, Agenstra Manager) und für jede aktive CloudInit-Konfiguration. Bei neuen Tarifen sind beide integrierten Optionen standardmäßig ausgewählt. Provider-Schlüssel wie `serverType` und `region` nutzen weiterhin das bestehende Provider-Schema.

Die Checkbox **Keine Bereitstellung (Bare-Server)** fügt `{ "type": "none" }` hinzu (Optionsschlüssel `none`). Sie wird angeboten, wenn das `service`-Enum des Providers `none` enthält (Hetzner und DigitalOcean), und ist nie vorausgewählt. Ein Tarif kann auch ausschließlich diese Option anbieten. Bestellungen erzeugen dann einen Bare-Server ohne CloudInit-Konfiguration (siehe [Server-Bereitstellung](./server-provisioning.md#server-ohne-bereitstellung)). Kunden können `none` nur bei Tarifen wählen, die diese Option anbieten.

`GET /service-plans/{id}/order-provisioning-options` liefert die Optionsliste für Kunden (Bezeichnungen, Beschreibungen und `childAddons`) für den Bestelldialog. Das Anhaken einer Option im Tarifeditor setzt auch die Haken ihrer Unter-Add-ons; optionale lassen sich wieder abwählen, verpflichtende bleiben gesperrt und werden beim Speichern in die erlaubten Add-ons des Tarifs aufgenommen.

## Bestellablauf für Kunden

Bestellt ein Kunde einen Tarif mit Bereitstellungsoptionen, läuft Folgendes ab:

1. Die Konsole lädt `GET /service-plans/{id}/order-provisioning-options`.
2. Gibt es mehr als eine Option, wählt der Kunde eine davon über `requestedConfig.provisioningOptionKey` aus (z. B. `integrated:agenstra-controller`, `custom:<uuid>` oder `none`).
3. Bei benutzerdefinierten Optionen lädt die Konsole `GET /service-plans/{planId}/cloud-init-configs/{configId}/order-fields` für die gewählte Konfiguration im aktuellen Tarif.
4. Im Bestelldialog erscheinen nur Variablen mit `showInOrderForm`.
5. Felder mit Admin-Standardwerten (statisch oder zufällig) sind optional (`required: false`) und liefern `hasDefault: true` in der Antwort der Bestellfelder. Die Standardwerte werden bei der Bestellung serverseitig aufgelöst und nicht an Kunden zurückgegeben.
6. Die Kundenwerte werden in `requestedConfig.env` als String-Map gesendet.
7. Das Backend entschlüsselt die Admin-Standardwerte, führt sie mit den Kundeneingaben zusammen und lehnt die Bestellung ab, wenn eine Pflichtvariable danach keinen Wert hat.

Welche Feldgruppen (integriert oder benutzerdefiniert) angezeigt werden, hängt von der gewählten Option ab. Ist im Tarif nur eine Option konfiguriert, wählt das Backend sie automatisch aus, ohne dass `provisioningOptionKey` nötig ist.

Die Pflicht-Unter-Add-ons der gewählten Option nimmt der Server in die Bestellung auf (im Add-on-Schritt gesperrt); optionale Unter-Add-ons sind vorausgewählt und abwählbar. Einmal-Tarife und Provider ohne Add-on-Unterstützung überspringen Unter-Add-ons.

## Bereitstellung

Benutzerdefiniertes cloud-init wird von `custom-configuration.utils` erstellt. Integrierte Stacks (Agenstra Controller, Agenstra Manager, Decabill Billing) sind eigene **Contributor-Module**: Jedes bringt seinen eigenen User-Data-Builder mit und registriert sich beim Nest-Start im `IntegratedStackRegistryService`. Der `CloudInitDispatchService` leitet `custom`-Vorlagen über den jsonb-Pfad und integrierte Schlüssel über die Registry weiter. Unbekannte integrierte Schlüssel schlagen fehl (kein stiller Fallback auf agenstra-controller).

Bei Anbietern mit `supportsRemoteUserData` (Hetzner, DigitalOcean) erreichen die erzeugten User-Data den Server über ein Startskript, das sie von der Billing-API abruft. Die Größe von Templates ist damit nicht mehr an die User-Data-Grenze des Anbieters gebunden. User-Data-Templates müssen dafür mit einem Shebang (`#!`) beginnen; andere Formate (etwa `#cloud-config`) bleiben in den User-Data. Siehe [Server-Bereitstellung](./server-provisioning.md) (Abruf der User-Data).

Die IDs der integrierten Services lauten `agenstra-controller` und `agenstra-manager` (Optionsschlüssel `integrated:agenstra-controller` / `integrated:agenstra-manager`). Die älteren Werte `controller` / `manager` werden beim Lesen älterer Tarif-Standardwerte, Servicetyp-Schemas oder Client-Anfragen weiterhin akzeptiert; gespeicherte Daten (einschließlich der Enums/`productServices` in `billing_service_types.config_schema`) schreibt die Migration `1775500000000_RenameIntegratedProvisioningServiceIds` um.

### Automatische Image-Updates

Der Hintergrund-Job **subscription-item-update** verbindet sich per SSH mit den bereitgestellten Hosts und führt das `buildUpdateCommand` des Stack-Moduls aus (`docker compose up -d --pull=always` für eigene Stacks; Agent-Manager-Hosts aktualisieren zuvor zusätzlich ihre Container-Isolations-Runtimes, siehe [Server-Bereitstellung](./server-provisioning.md#update-scheduler-für-abonnementpositionen)). **Benutzerdefinierte Service-Positionen werden übersprungen**, da ihr Runtime-Layout je CloudInit-Vorlage festgelegt ist (einzelner Compose-Service, optional reiner User-Data-Modus) und nicht zum gebündelten Stack-Update-Befehl passt. Betreiber müssen Vorlagen- oder Image-Änderungen für benutzerdefinierte Instanzen manuell ausrollen (erneute Bereitstellung, SSH oder ein künftiger vorlagenspezifischer Update-Pfad). Unbekannte oder reine Tab-Module für integrierte Stacks werden übersprungen.

`workDir` muss dem Muster `/opt/<segment>` mit alphanumerischen Pfadsegmenten entsprechen. Die Werte werden beim Speichern durch Administratoren validiert und in den generierten Bootstrap-Skripten in Anführungszeichen gesetzt.

### Modus „simple“

Die generierte User-Data:

1. installiert Docker CE auf dem Host,
2. schreibt eine `docker-compose.yml` mit einem einzelnen Service in das konfigurierte Arbeitsverzeichnis,
3. fügt die aufgelösten Umgebungsvariablen in die Service-Definition ein,
4. startet den Stack beim ersten Boot.

### Modus „compose-template“

Nutzt dasselbe Bootstrap-Skript wie der Modus „simple“, schreibt aber nach der Platzhalterersetzung eine von Administratoren erstellte Docker-Compose-Vorlage statt der eingebauten Compose-Datei mit einem einzelnen Service.

### Modus „user-data-template“

Führt das von Administratoren erstellte cloud-init-User-Data-Skript nach der Platzhalterersetzung aus. In diesem Modus sind Betreiber für die gesamte Bereitstellungslogik verantwortlich.

Die Admin-Oberfläche bietet über **Beispiel laden** ein Startskript, das Docker installiert, SSH konfiguriert, eine Compose-Datei unter `{{WORK_DIR}}` schreibt und den Stack startet. Ergänzen Sie den `environment`-Block der Compose-Datei um Zeilen wie `API_KEY: {{env.API_KEY}}`, nachdem Sie passende Umgebungsvariablen in der Konfiguration definiert haben.

Benutzerdefinierte Stacks enthalten in v1 weder Nginx noch Let's Encrypt. TLS-Terminierung ist für diese Serviceart nicht vorgesehen.

## Weiterführende Dokumentation

- **[Server-Bereitstellung](./server-provisioning.md)** Bereitstellung über Provider und cloud-init im Überblick
- **[Servicetypen und Tarife](./service-types-and-plans.md)** Tarif-Standardwerte und Admin-Katalog
- **[Abonnements](./subscriptions.md)** Bestellablauf und `requestedConfig`
- **[API-Referenz](../api-reference/README.md)** OpenAPI-Schemas
