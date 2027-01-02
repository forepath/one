<!-- nav: Servicetypen und Tarife -->

# Servicetypen und Tarife

Von Admins verwalteter Katalog aus Bereitstellungs-Providern, Servicetypen und bepreisten Tarifen, der Kunden und öffentlichen Marketing-Endpoints zur Verfügung steht.

## Übersicht

Servicetypen legen fest, welcher Bereitstellungs-Provider (falls vorhanden) hinter einem Produkt steht. Tarife ergänzen Preise, Abrechnungsintervalle, Margen und die Standardkonfiguration des Providers. Die Admin-Oberfläche der Billing Console und der öffentliche Katalog nutzen dieselbe Registry im Backend.

## Servicetypen

Ein Servicetyp verknüpft einen Produktnamen mit einer oder mehreren austauschbaren Provider-IDs (zum Beispiel `hetzner`, `digital-ocean`), die dieselbe `compatibilityGroup` der Registry teilen, oder bei Typen ohne Infrastruktur mit **Keine** (kein Cloud-Provider). Siehe [Provider-Auswahl durch Kunden](./customer-provider-selection.md).

### Admin-Endpoints

| Methode | Pfad                  | Zweck                            |
| ------- | --------------------- | -------------------------------- |
| GET     | `/service-types`      | Servicetypen auflisten           |
| POST    | `/service-types`      | Servicetyp anlegen (Admin)       |
| GET     | `/service-types/{id}` | Servicetyp abrufen               |
| POST    | `/service-types/{id}` | Servicetyp aktualisieren (Admin) |
| DELETE  | `/service-types/{id}` | Servicetyp löschen (Admin)       |

### Provider-Registry

`GET /service-types/providers` liefert die registrierten Bereitstellungs-Provider mit:

- Provider-ID und Anzeigename
- optionaler `compatibilityGroup` für austauschbare Servicetypen mit mehreren Providern
- optionalem `configSchema` für die Admin-Oberfläche und die Validierung von Abonnements
- dynamischen Metadaten aus Plugins von `DYNAMIC_BILLING_PROVIDER_METADATA`

Die eingebauten Provider Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure und dataforest registrieren sich beim Start als **Contributor-Nest-Module** (Metadaten + Bereitstellungs-Hooks) mit `compatibilityGroup: host-cloud-init`. Weitere Provider lassen sich über [Dynamische Provider-Plugins](./dynamic-provider-plugins.md) registrieren (`DYNAMIC_BILLING_PROVIDER_METADATA` oder vollständige `DYNAMIC_BILLING_PROVIDER_MODULES` mit optionalem `nestModule`).

Provider haben eine Art: `server` (Standard) oder `domain` (Registrare). `GET /service-types/providers?kind=` filtert danach. Ein Servicetyp enthält nur Provider einer Art; Domain-Tarife rechnen ein Jahr im Voraus ab und enthalten immer die Add-ons Domain und DNS, siehe [Domains](./domains.md). Die öffentlichen Angebote lassen Domain-Tarife weg, solange nicht ihr Servicetyp angefragt wird (`serviceTypeId`); so erscheinen sie nie als günstigster Tarif.

### Konfigurationsschema

Das optionale `configSchema` ist ein Objekt ähnlich einem JSON-Schema:

- **`properties`** Felddefinitionen mit `type`, `description` und optionalem `enum`
- **`basePriceFromField`** Ist es gesetzt (zum Beispiel `serverType`), lädt die Konsole die Optionen aus `GET /service-types/providers/{providerId}/server-types` und verwendet den gewählten `priceMonthly` als Basispreis des Tarifs

Enum-Felder werden in der Billing Console als Auswahlfelder dargestellt.

### Ausschluss des gesetzlichen Widerrufs

Servicetypen können **`disallowStatutoryWithdrawal`** setzen (Admin-Checkbox in der Billing Console). Ist der Wert true:

- Der gesetzliche Widerruf nach der Bereitstellung ist für Abonnements dieses Typs gesperrt.
- Noch nicht bereitgestellte Bestellungen bleiben widerrufbar.
- Öffentliche und Admin-Antworten zu Tarifen enthalten `withdrawalPolicy.allowedAfterProvisioning: false` für die Texte im Checkout.

### Anbieter-Standardwerte (Plattform-Zugangsdaten)

Jeder Servicetyp kann **Plattform**-Umgebungsvariablen überschreiben, die der Billing Manager für Aufrufe der Provider-APIs verwendet (Server anlegen, löschen, starten, stoppen, Verfügbarkeitsprüfungen, Auflisten der Servertypen für Admins). Davon getrennt sind die **Produktstandards** der Tarife (`providerConfigDefaults`), die Werte für die Skript-Vorlagen der Kunden-VMs festlegen (einschließlich der verschachtelten `hetznerApiToken` / `digitaloceanApiToken` für die verschachtelte Bereitstellung durch Agenten).

| Ebene                  | Wo konfiguriert                    | Beispiele                                             | Zweck                                                                       |
| ---------------------- | ---------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Anbieter-Standardwerte | Servicetyp (`POST /service-types`) | `HETZNER_API_TOKEN`, `AWS_PROVISIONING_ACCESS_KEY_ID` | Eigene API-Aufrufe von Decabill zum Bereitstellen und Verwalten von Servern |
| Produktstandards       | Tarif (`providerConfigDefaults`)   | `region`, `serverType`, verschachtelte VM-Token       | Konfiguration, die per cloud-init in Kundeninstanzen eingefügt wird         |

Admin-Oberfläche: eingeklappter Abschnitt **Anbieter-Standardwerte** unter `/administration/service-types` (entspricht den **Produktstandards** der Tarife). Lassen Sie Felder leer, um die globalen Umgebungsvariablen zu verwenden.

Verhalten der API:

- `GET /service-types/providers` enthält `envDefaultFields` pro Provider (Feld-Metadaten für die Admin-Oberfläche).
- `providerDefaults` ist beim Anlegen und Aktualisieren nur beschreibbar; Antworten enthalten nur die Flags `providerDefaultsConfigured` (nie die geheimen Rohwerte).
- Die überschreibenden Werte werden verschlüsselt gespeichert (AES-256-GCM über `ENCRYPTION_KEY`, wie andere Geheimnisse der Abrechnung).
- Auflösung: Ein vollständiger gespeicherter Satz hat Vorrang, sonst gelten die Mandanten-Einstellungen und Umgebungsvariablen. Werte beider Ebenen werden nie gemischt (wichtig bei AWS, Azure und dataforest, die mehrere Werte benötigen). Ein Provider ohne vollständigen Satz ist nicht nutzbar, siehe [Nutzbare Provider](./customer-provider-selection.md#nutzbare-provider).

`GET /service-types/providers/{providerId}/server-types?serviceTypeId={uuid}` verwendet die Zugangsdaten dieses Servicetyps, wenn Servertypen gegen ein eigenes Token geprüft werden.

### Servertypen

`GET /service-types/providers/{providerId}/server-types` liefert Servertypen mit ID, Name, Spezifikation (Kerne, Arbeitsspeicher, Festplatte), `priceMonthly` und `priceHourly`. Dafür müssen Zugangsdaten des Providers hinterlegt sein. Vultr, Akamai (Linode), AWS, Azure und dataforest bieten je Region andere Typen und Preise: Übergeben Sie `region` (auch bei `os-images`).

### Katalogwährung des Providers

Jedes Provider-Modul gibt die Währung seiner Katalogpreise an (`catalogCurrency`; Hetzner, Azure und dataforest `EUR`; DigitalOcean, Vultr, Akamai (Linode) und AWS `USD`; fehlend bedeutet EUR). Tarife, Abonnements und alle aus einem Katalog abgeleiteten Preise sind in EUR. Katalogpreise in einer anderen Währung werden daher zum **heutigen** Wechselkurs in EUR umgerechnet (neuester EZB-Kurs oder manueller Kurs von höchstens 14 Tagen, siehe [Buchhaltung](./accounting.md)), bevor sie verwendet werden: für Basispreise von Tarifen, Kundenpreise pro Servertyp, Bestellungen, Konfigurationsänderungen, Rechnungen von Abonnements ohne gespeicherten Basispreis und die [nächtliche Neuberechnung](./automatic-price-recalculation.md). Die Servertyp-Antwort enthält dann `currency: EUR`, und Admins sehen zusätzlich `providerCurrency`, `providerPriceMonthly` und `providerPriceHourly` (die ursprünglichen Katalogpreise).

Ohne Kurs wird ein Katalogpreis in Fremdwährung nie als EUR verwendet:

- Die Servertypliste lässt `priceMonthly`, `priceHourly` und `customerPrice` weg und setzt `priceUnavailable: true`; öffentliche „ab“-Preise überspringen diese Servertypen.
- Bestellungen und Konfigurationsänderungen, die einen solchen Preis benötigen, schlagen mit 400 fehl („no exchange rate ... try again later“).
- Die nächtliche Neuberechnung überspringt den Tarif mit einer Warnung und behält den letzten bekannten EUR-Basispreis.
- Abonnements mit gespeichertem Basispreis (`billingBasePrice`, alle Bestellungen, seit Basispreise als Snapshot gespeichert werden) rechnen weiterhin damit ab; nur ältere Elemente ohne gespeicherten Basispreis benötigen den Live-Preis.

Der Job für die EZB-Kurse läuft, sobald ein aktiver Servicetyp einen Provider verwendet, dessen Katalog nicht in EUR ist.

### Bezeichnungen der Standorte

`GET /service-types/providers/{providerId}/locations` liefert Standortoptionen mit technischer `id` (Slug) und lesbarem `name`. Die Billing Console verwendet sie für die Enum-Auswahllisten von `location`/`region`. Die Bezeichnungen stammen aus der Provider-API mit statischen Fallbacks; Schema-Enums und gespeicherte Konfigurationswerte bleiben technische Slugs.

### Betriebssystem-Images

`GET /service-types/providers/{providerId}/os-images` liefert die Betriebssystem-Images von Providern, die eine Betriebssystemwahl unterstützen (`supportsOsImageSelection`; alle eingebauten Provider): kanonische `id` (zum Beispiel `ubuntu-26.04`), Image-Referenz des Providers, `label`, `architectures` und optional `regions`. Andere Provider liefern eine leere Liste. Servertypen tragen `architecture` (`x86`, `arm`), damit nur passende Images angeboten werden. Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

## Tarife

Tarife legen die Preise und Abrechnungsregeln für Kunden fest. Meist gehören sie zu einem Servicetyp (mit Provider oder manuell). Sie können auch **`serviceTypeId: null`** verwenden, für reine Abrechnungstarife, die nichts bereitstellen.

### Tarife ohne Servicetyp (`null`)

- API und Admin-Oberfläche verwenden **`null`** (oder lassen das Feld beim Anlegen weg) für „keine Bereitstellung“ — keinen Platzhalter-String.
- In der Datenbank steht `NULL` in `billing_service_plans.service_type_id` (und bei Bestellung an den Abonnementpositionen); Antworten geben `null` aus.
- Das Formular zum Anlegen setzt die Auswahl des Servicetyps standardmäßig auf **Keine (kein Deployment)**; einen Platzhalter „Servicetyp wählen“ gibt es nicht.
- Eine Bestellung erzeugt eine sofort aktive Abonnementposition ohne Cloud-Bereitstellung, Verfügbarkeitsprüfung, Add-ons oder Nachbestellungen.
- Standort- und Servertypauswahl durch Kunden sowie `autoRecalculatePriceDaily` werden für Tarife mit `serviceTypeId` null abgelehnt.
- Tarife haben eine eigene `tenant_id`, damit die Mandantenisolation auch ohne Join auf den Servicetyp funktioniert.

Für CRUD-Operationen an Tarifen und für Elemente, die ohne Bereitstellung erfüllt werden, gibt es keine eigenen Webhook-Events (wie bei anderen Providern ohne Cloud). Kundenbestellungen senden weiterhin `subscription.created` und die zugehörigen Abrechnungs-Events.

### Admin-Endpoints

| Methode | Pfad                                             | Zweck                                                                   |
| ------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| GET     | `/service-plans`                                 | Tarife auflisten                                                        |
| POST    | `/service-plans`                                 | Tarif anlegen (Admin)                                                   |
| GET     | `/service-plans/{id}`                            | Tarif abrufen                                                           |
| GET     | `/service-plans/{id}/order-provisioning-options` | Vom Kunden wählbare Bereitstellungsoptionen mit Unter-Add-ons auflisten |
| POST    | `/service-plans/{id}`                            | Tarif aktualisieren (Admin)                                             |
| DELETE  | `/service-plans/{id}`                            | Tarif löschen (Admin); 400, wenn noch Abonnements darauf verweisen      |

### Tariffelder (konzeptionell)

- **`serviceTypeId`** UUID eines Servicetyps aus dem Katalog oder **`null`** für keine Bereitstellung
- Titel, Beschreibung und Aktiv-Flag
- Abrechnungsintervall (stündlich, täglich, monatlich, **jährlich**, **einmalig**). Einmalige Tarife (`once`) werden bei der Aktivierung einmal berechnet und laufen bis zur Kündigung; die wiederkehrenden Einstellungen (Intervallwert, Abrechnungstag, Kündigung zum Periodenende, Vorauszahlung, Mindestlaufzeit, Kündigungsfrist, tägliche Neuberechnung) werden zurückgesetzt, und Add-ons werden abgelehnt. Ein Tarif mit Abonnements kann nicht zwischen einmalig und einem wiederkehrenden Intervall wechseln (legen Sie stattdessen einen neuen Tarif an). Siehe [Shop und Bestellungen](./shop-and-orders.md#einmalige-tarife).
- **`orderHandling`** `instant` (Standard) oder `confirmation`: Bestellungen warten in `pending_confirmation`, bis ein Admin sie bestätigt (`POST /admin/billing/subscriptions/{id}/confirm|decline`)
- **`inventoryArticles`** Artikel, die mit dem Tarif ausgegeben werden, jeweils mit einem `mode`: `per_period` (Entnahmeanforderung pro Periodenrechnung), `once` (eine Entnahmeanforderung bei der Aktivierung) oder `lending` (eine Leihanforderung bei der Aktivierung). Tarife mit Artikeln benötigen für die Bestellung eine Lieferadresse und sind nur bestellbar, solange jeder Artikel seinen Mindestbestand nicht unterschreitet; Kunden sehen die Artikel über `GET /shop/plan-articles/{planId}` (`ServicePlanResponse.requiresDeliveryAddress`).
- **`billInAdvance`** Bei true wird zu Beginn der Periode berechnet (Vorauszahlung); Standard ist false (nachträglich). Nicht kombinierbar mit nutzungsbasierter Messung. Siehe [Vorauszahlung und jährliches Intervall](./advance-billing-and-yearly-interval.md) und [Nutzungszähler](./usage-meters.md).
- **Tarifzähler** werden über `GET/POST /service-plans/{id}/meters` zugeordnet (optional mit abweichendem Einzelpreis und abweichender Inklusivnutzung). In `ServicePlanResponse.meters` steht die wirksame Menge: explizite Tarifzuordnungen plus vom Servicetyp des Tarifs geerbte Zähler (`inherited=true`). Geerbte Zähler sind in der Tarifoberfläche fest.
- **Servicetyp-Zähler** werden über `GET/POST /service-types/{id}/meters` zugeordnet. Vom Provider deklarierte Zähler werden als Pflichtzähler synchronisiert (`source=provider`); Admins können zusätzliche manuelle Zähler zuordnen. Siehe [Nutzungszähler](./usage-meters.md).
- **`autoRecalculatePriceDaily`** Bei true aktualisiert ein nächtlicher Job den Katalog-Basispreis vom Provider und überführt berechtigte Abonnements (Standard false, Opt-in; für Tarife mit `serviceTypeId` null nicht zulässig). Siehe [Automatische tägliche Preisneuberechnung](./automatic-price-recalculation.md).
- **Kaufmännische Migration durch Admins** beim Aktualisieren eines Tarifs, optionales Request-Feld `migrateExistingSubscriptions` (wird nicht gespeichert). Ist es true **und** ändern sich `basePrice`, `marginPercent`, `marginFixed` oder `taxCategory` tatsächlich, überführt ein Job `plan-price-migrate.unit` berechtigte Abonnements mit derselben Verrechnung, demselben Neustart der Widerrufsfrist und derselben zusammengefassten Preisänderungs-E-Mail wie die nächtliche Neuberechnung. Ohne diese Option wirken sich Aktualisierungen nur auf neue Bestellungen aus.
- Basispreis, Marge und berechneter Gesamtpreis für den Kunden
- `providerConfigDefaults`, die bei der Bestellung mit der `requestedConfig` des Kunden zusammengeführt werden (leer bei Tarifen mit `serviceTypeId` null)
- Bei Bereitstellungstarifen wählen Kunden aus `provisioningOptions` (integrierte `agenstra-controller`/`agenstra-manager`/`decabill-billing`, eigene Skripte und/oder `none` für einen Server ohne Bereitstellungsprozess). Die drei Stufen — **Provider** (Contributor-Module), **integrierte Stacks** (Contributor-Module für Controller/Manager/Billing) und **Add-ons** (Container + Katalog) — folgen demselben Registrierungsmuster für Contributors; eigene Skripte bleiben jsonb-Vorlagen der Admins. Admins konfigurieren diese ausschließlich in der durchsuchbaren Liste **Vom Kunden wählbare Optionen** im Tarifeditor. **Keine Bereitstellung (Bare-Server)** erzeugt den Server ohne vorinstallierten Software-Stack und ohne Skript; er erhält nur die SSH-Grundeinstellungen (siehe [Server-Bereitstellung](./server-provisioning.md#server-ohne-bereitstellung)). Die Felder der **Produktstandards** beschränken sich auf die angehakten Optionen. Neue Tarife enthalten standardmäßig jeden verfügbaren integrierten Stack aus dem Provider-Enum `service` (Agenstra Controller, Agenstra Manager, Decabill Billing und Stacks aus `DYNAMIC_INTEGRATED_STACK_MODULES`); der Editor listet die integrierten Skripte der Stacks. Bestehende ältere Tarife werden durch die Migration `1772000000000_CloudInitAndPlanProvisioningConsolidated` angeglichen. Die integrierten Service-IDs wurden durch die Migration `1775500000000_RenameIntegratedProvisioningServiceIds` von `controller`/`manager` in `agenstra-controller`/`agenstra-manager` umbenannt (die Parser zur Laufzeit akzeptieren weiterhin die alten Aliase).
- **Add-ons** werden über `allowedAddonIds` / `mandatoryAddonIds` angeboten (siehe [Add-ons: Verknüpfung mit Tarifen](./addons.md#verknüpfung-mit-tarifen)). Das Anhaken eines Add-ons oder einer Bereitstellungsoption im Tarifeditor setzt auch die Haken seiner [Unter-Add-ons](./addons.md#unter-add-ons); optionale lassen sich wieder abwählen, verpflichtende bleiben gesperrt. Beim Speichern werden Pflicht-Unter-Add-ons der erlaubten Add-ons und aller Bereitstellungsoptionen in `allowedAddonIds` aufgenommen. Tarifen mit integrierten Stacks wird kein Add-on mehr aufgezwungen (auch nicht Container); bestehende Tarife behalten ihre gespeicherten Listen. Bei der Bestellung werden Pflicht-Unter-Add-ons immer hinzugefügt und gelten als implizit erlaubt, auch wenn der Tarif vor der Verknüpfung gespeichert wurde.
- `billing_day_of_month` zur Ausrichtung der Abonnementperioden
- **Zahlungs- und Lieferbedingungen** (`paymentDueDays`, `deliveryTermsCode` / `deliveryTermsPlace` / `deliveryTermsText`): optionale tarifbezogene Abweichungen von den Bedingungen `BILLING_DEFAULT_*`, die für die Abonnementrechnungen des Tarifs gelten und bei der Ausstellung eingefroren werden. `ServicePlanResponse.effectiveDocumentTerms` und das öffentliche Angebot geben die aufgelösten Bedingungen aus. Siehe [Zahlungs- und Lieferbedingungen](./document-terms.md).
- `allowCustomerLocationSelection`, wenn eine abweichende Standortwahl unterstützt wird (nicht bei `serviceTypeId` null)
- `allowCustomerServerTypeSelection` und `allowedServerTypes`, wenn eine abweichende Servertypwahl unterstützt wird (Provider-Schema `basePriceFromField: 'serverType'`; nicht bei `serviceTypeId` null)
- `allowCustomerOsImageSelection` und `allowedOsImages` (kanonische Image-IDs; leer = alle Images), wenn ein Provider des Tarifs einen Image-Katalog hat; `providerConfigDefaults.osImage` (und `osImageByProvider` bei Tarifen mit mehreren Providern) ist das Standard-Image, ohne Angabe `ubuntu-26.04` (nicht bei `serviceTypeId` null; siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md))
- `allowCustomerProviderSelection` und `allowedProviders`, wenn der Servicetyp mehrere austauschbare Provider hat; die Freigabeliste des Tarifs muss eine Teilmenge der `allowedProviders` des Typs sein (siehe [Provider-Auswahl durch Kunden](./customer-provider-selection.md))
- Die `configSchema.properties` eines Providers können `scope: "server"` oder `scope: "product"` setzen, um den Tarifeditor zu steuern. Serverfelder bleiben unter **Standardkonfiguration Anbieter**; Produktfelder erscheinen unter **Produktstandards**, wenn ein gewählter integrierter Stack sie deklariert (`productConfigFields`, siehe [Skripte: Integrierte Skripte](./scripts.md#integrierte-skripte)). Eine gespeicherte Liste `productServices` wird ignoriert. Das `enum` der Eigenschaft `service` wird live aus den registrierten Stacks geliefert (`GET /service-types/providers`).

### Deaktivierte Tarife

`isActive: false` nimmt einen Tarif aus dem Kundenkatalog: `GET /service-plans` listet für Kunden nur aktive Tarife (Admins, Manager und der statische API-Schlüssel sehen alle), und `GET /service-plans/{id}` antwortet Kunden bei einem deaktivierten Tarif mit `404`. Selbstbestellungen (`POST /subscriptions`) und erneute Versuche von Nachbestellungen durch Kunden lehnen einen deaktivierten Tarif ab (`400`). Angebote können deaktivierte Tarife weiterhin bewusst verwenden (der Angebotseditor listet jeden Tarif, z. B. ausgelaufene oder private Tarife für einen einzelnen Kunden), sodass die Annahme eines solchen Angebots das Abonnement anlegt. Bestehende Abonnements sind nicht betroffen.

Kunden erhalten nur die Vorauswahlschlüssel von `providerConfigDefaults` (`serverType`, `serverTypeByProvider`, `geographyByProvider`, `region`, `location`, `osImage`, `osImageByProvider`); Bereitstellungsoptionen, IDs von Skripte, Add-on-Listen und andere Provider-Einstellungen sehen nur Admins.

### Preise in anderen Währungen

EUR ist die kanonische Katalogwährung: Der Kundenpreis pro Periode (Basispreis plus Margen) bleibt am Tarif. Für Kunden, die in einer anderen Währung abgerechnet werden, ist der Preis entweder **explizit** (pro Währung von Hand festgelegt) oder zum EZB-Tageskurs aus dem EUR-Kundenpreis **abgeleitet** und auf die kleinste Einheit der Währung gerundet. Mandanten, die nur EUR verwenden, sind nicht betroffen.

- `POST /service-plans` und `POST /service-plans/{id}` akzeptieren `prices: [{ currency, amount }]` (bekannte ISO-4217-Codes außer der Basiswährung und EUR, jeder nur einmal, Betrag mindestens 0 mit den Dezimalstellen der Währung). Wird die Liste gesendet, ersetzt sie alle expliziten Preise des Tarifs; fehlt sie, bleiben sie erhalten. Ungültige Preise schlagen mit 400 fehl, bevor der Tarif gespeichert wird. Mit `migrateExistingSubscriptions` überführt eine Änderung dieser Preise Abonnements wie eine EUR-Preisänderung.
- Admin-Antworten enthalten `prices` (explizit) und `currencyPrices`: den wirksamen Preis pro relevanter Währung (explizite Währungen plus die vom Mandanten verwendeten Währungen, d. h. seine Standard-Kundenwährung und die Abrechnungswährungen seiner Kunden) mit `source` `explicit` oder `derived` (`rate`, `rateDate`) oder `amount: null`, wenn kein Kurs existiert. Kunden erhalten diese Felder nicht.
- Abweichende Zählereinstellungen von Tarifen und Servicetypen haben eigene `prices` (siehe [Nutzungszähler](./usage-meters.md)).
- `GET /admin/billing/catalog-prices/preview?targetType=&eurAmount=&currencies=` liefert, was ein EUR-Betrag in diesen Währungen kostet (wird von den Editoren der Konsole vor dem Speichern verwendet).
- Beim Löschen eines Tarifs werden seine expliziten Preise und die seiner abweichenden Zählereinstellungen entfernt.

**Basiswährung.** Ein Tarif kann in einer anderen Währung als EUR bepreist werden (`baseCurrency` beim Anlegen / Aktualisieren): `basePrice` und `marginFixed` werden dann in dieser Währung eingegeben (gespeichert als `baseCurrencyBasePrice` / `baseCurrencyMarginFixed`). Beim Speichern werden die kanonischen EUR-Spalten zum EZB-Kurs dieses Tages abgeleitet, und der Kundenpreis in der Basiswährung wird als verwalteter expliziter Preis gespeichert, sodass Kunden, die in dieser Währung abgerechnet werden, genau den eingegebenen Preis zahlen; jede andere Währung folgt den obigen Regeln (expliziter Preis, sonst aus EUR abgeleitet). Die Basiswährung darf nicht in `prices` aufgeführt werden. Tarife mit Provider-Preisen (Servertypwahl durch Kunden, tägliche Preisneuberechnung) bleiben in EUR (sonst 400).

Der Tarifeditor der Konsole hat neben dem Basispreis eine Auswahl der Preiswährung und einen Abschnitt **Preise in anderen Währungen**: Währung und Betrag pro Zeile sowie einen schreibgeschützten Hinweis mit dem abgeleiteten Preis (heutiger EZB-Kurs) für Zeilen ohne Betrag und für die verwendeten Währungen.

### Einrichtungsgebühr und Erstpreis

Jeder wiederkehrende Tarif und jedes Add-on kann zwei weitere Preise haben, in beiden Preissets (Standard und [Kunden-Cloud](./customer-cloud-accounts.md#preise)) und in jeder Währung. Sie werden beim Anlegen und Aktualisieren als `startRates` gesendet:

| Feld             | Bedeutung                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `setupFee`       | Wird einmal mit der ersten Rechnung berechnet. Bei einem Widerruf vollständig erstattet                                     |
| `firstBasePrice` | Basispreis der ersten Abrechnungsperiode; Margen gelten wie üblich. Leer: von Anfang an der reguläre Preis. `0` ist möglich |

- Nicht gesendete Felder bleiben unverändert, `null` entfernt einen Preis. `setupFeePrices` und `firstPrices` enthalten Beträge in anderen Währungen, sonst gilt der EZB-Kurs. Die Felder `customerCloud…` enthalten das Kunden-Cloud-Preisset.
- Der spätere Preis steht immer neben einem abweichenden Erstpreis: in der Tarifliste, im Warenkorb, in der Auftragsbestätigung, in E-Mails und auf Websites.
- Die Preise werden bei der Bestellung am Abonnement eingefroren. Eine Tarifänderung berechnet nie erneut eine Einrichtungsgebühr; ein später hinzugefügtes Add-on berechnet seine eigene.
- **Angebote** können alle drei Preise je Position aushandeln. Die Angebotssumme enthält den regulären Preis eines Zeitraums; Einrichtungsgebühr und Erstpreis stehen auf der Angebotsseite und im PDF unter der Position. **Aktionen** mindern den Erstpreis, solange er gilt.
- Einmalige Tarife und Nutzungszähler haben beides nicht. Tarife ohne diese Felder rechnen genau wie bisher ab.
- Öffentliche Angebote enthalten `setupGross` und `firstPriceGross`.

### Standortwahl durch Kunden

Ist `allowCustomerLocationSelection` true **und** definiert das zusammengeführte Provider-Schema `region` oder `location` als String mit einem nicht leeren Enum, können Kunden den Standort in der `requestedConfig` von `POST /subscriptions` übergeben. Wird das Flag ohne unterstütztes Schema gesetzt, wird 400 zurückgegeben.

`region` und `location` werden beim Zusammenführen und bei der Bereitstellung als Aliase behandelt.

### Servertypwahl durch Kunden

Ist `allowCustomerServerTypeSelection` true **und** hat das wirksame Provider-Schema `basePriceFromField: 'serverType'`, konfigurieren Admins `allowedServerTypes`, und Kunden können `serverType` in der `requestedConfig` von `POST /subscriptions` übergeben. Der Wert muss in `allowedServerTypes` enthalten sein; andernfalls wird der Request abgelehnt. Eine **leere Liste erlaubt jeden Servertyp** der Provider des Tarifs: Der Typ muss dann im Katalog des Providers für die Region existieren und dort einen Preis haben, wenn der Tarif den Server berechnet. Das schließt sehr große Server ein, die der Provider Ihnen auf der Infrastruktur der Plattform in Rechnung stellt. Ist das Flag false, wird `serverType` vor dem Zusammenführen aus der `requestedConfig` entfernt.

Ist die Servertypwahl durch Kunden aktiviert, wird der `priceMonthly` des aufgelösten Servertyps als `billingBasePrice` an den Abonnementpositionen gespeichert, für die wiederkehrende Abrechnung und für Erstattungen beim Widerruf. Die Preisvorschau folgt derselben Regel: Live-Katalogpreise ersetzen `basePrice` nur, wenn die Auswahl aktiviert ist. Ist die Auswahl deaktiviert, verwendet die kaufmännische Preisberechnung den gespeicherten `basePrice` des Tarifs, auch wenn `providerConfigDefaults` noch einen `serverType` für die Bereitstellung enthält.

Tarife mit `autoRecalculatePriceDaily` verwenden stattdessen den Preis der genauen Kombination aus Provider, Region und Servertyp, wie ihn der nächtliche Lauf gespeichert hat. Siehe [Preise je Provider, Region und Servertyp](./automatic-price-recalculation.md#preise-je-provider-region-und-servertyp).

### Provider-Einstellungen eines Tarifs

Neben Region und Servertyp können Tarife bei AWS und Azure `diskSizeGb` setzen (Systemfestplatte in GB, Standard 32, Teil des Preises), bei AWS außerdem `subnetId` und `securityGroupId`, bei Azure `networkSecurityGroupId`. Die IDs beziehen sich auf das Plattform-Konto und entfallen bei Bestellungen in einem Kunden-Cloud-Konto. Siehe [Server-Bereitstellung](./server-provisioning.md#unterstützte-provider).

### Betriebssystemwahl durch Kunden

Jeder bereitgestellte Server wird aus einem Betriebssystem-Image erstellt, das bei der Bestellung ermittelt wird. `providerConfigDefaults.osImage` (bzw. `osImageByProvider[provider]`, wenn der Tarif mehrere Provider anbietet) ist das Standard-Image des Tarifs; ohne Angabe wird `ubuntu-26.04` verwendet. Ist `allowCustomerOsImageSelection` true, können Kunden `osImage` (kanonische ID) in der `requestedConfig` von `POST /subscriptions` übergeben; ist das Flag false, wird `osImage` vor dem Zusammenführen entfernt und der Server wählt das Image vor.

Wählbar sind die Images des Provider-Katalogs (passend zu Architektur des Servertyps und Region) ∩ `allowedOsImages` (leer = alle) ∩ die `compatibleOsImages` der Bereitstellungsoption und jedes gewählten Add-ons. Tarife werden beim Speichern geprüft: Jede Bereitstellungsoption muss mindestens ein Image übrig lassen, und das Standard-Image muss zu mindestens einer Option passen (sonst 400; Optionen, zu denen es nicht passt, wählen ihr neuestes kompatibles Image vor). Webhook: `service_plan.allowed_os_images_changed`. Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

### Admin-Route für Skripte

Betreiber verwalten Vorlagen in der Billing Console unter `/administration/scripts` (Menübezeichnung **Konfigurationen**, unter **Anbieter**). Siehe **[Skripte](./scripts.md)**.

## Öffentlicher Katalog

Endpoints ohne Authentifizierung für externe Preisseiten:

| Methode | Pfad                                               | Zweck                                                                        |
| ------- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| GET     | `/public/service-plan-offerings`                   | Paginierte aktive Tarife (nur Marketing-Felder)                              |
| GET     | `/public/service-plan-offerings/cheapest`          | Günstigster aktiver Tarif                                                    |
| GET     | `/public/service-plan-offerings/{planId}/options`  | Provider, Regionen, Servertypen und Add-ons eines Tarifs mit Endpreisen      |
| POST    | `/public/service-plan-offerings/{planId}/estimate` | Preis einer Auswahl                                                          |
| GET     | `/public/domain-endings`                           | Domain-Endungen mit Erstpreis, Transfer, Verlängerung und Einrichtungsgebühr |

Die beiden Tarif-Routen mit `options` und `estimate` dienen Preisrechnern auf Websites (60 Anfragen pro Minute und Client). Sie rechnen wie echte Bestellungen mit der Inlandssteuer des Ausstellers und geben nie Providerpreise, Margen oder Zugangsdaten zurück. Eine Auswahl, die der Tarif nicht anbietet, wird abgelehnt; inaktive oder nicht bestellbare Tarife antworten mit `404`. Mit `customerCloud` antworten Tarife, die [Cloud-Konten des Kunden](./customer-cloud-accounts.md) erlauben, mit deren Preisen.

`GET /public/domain-endings` nennt jede Endung der aktiven [Domain-Tarife](./domains.md) einmal, mit dem günstigsten Tarif und in der Währung aus `?currency=` (30 Anfragen pro Minute und Client). Die Preise werden wie bei einer Bestellung berechnet, mit den Add-ons, die jede Bestellung des Tarifs enthält (Domain und DNS), und der Inlandssteuer des Ausstellers. Registrare, deren Preise und Margen sind nicht Teil der Antwort. Tarife, die ein eigenes Registrar-Konto des Kunden verlangen, und Endungen ohne Preis fehlen in der Liste. Ob ein Name frei ist, wird nur für angemeldete Kunden geprüft.

Jedes Add-on der Optionen nennt `preselected` (standardmäßig eingeschaltet), `feature` (Modulschlüssel eines integrierten Add-ons, sonst `null`) und `fields` (seine Bestellfelder mit fester Auswahl, zum Beispiel die automatischen Updates des Add-ons Updates).

Bei Tarifen mit [Auswahl des Betriebssystems](./customer-os-image-selection.md) nennt `osImages` die Images, die in der Region zur Wahl stehen (nach Freigabeliste des Tarifs, Bereitstellungsoptionen und verpflichtenden Add-ons), und `osImage` das vorausgewählte. `incompatibleOsImages` eines Add-ons nennt die angebotenen Images, auf denen es nicht läuft. Die Liste ist leer, wenn die Plattform keine Zugangsdaten für den Provider hat (eigene Cloud-Accounts der Kunden); das Betriebssystem wird dann bei der Bestellung gewählt.

**Link in den Bestellassistenten.** Ein Preisrechner kann seine Auswahl an die Konsole übergeben: `/subscriptions?order=true&plan=<planId>` öffnet den Assistenten für den Tarif, weitere Parameter wählen den Rest vor. Unbekannte oder nicht verfügbare Werte werden ignoriert, und die API prüft jede Bestellung erneut. Ohne Tarif öffnet `/orders/subscriptions?order=true&serviceType=<serviceTypeId>` den Tarifkatalog, gefiltert auf einen Servicetyp (`serviceType=domain`: alle Domain-Tarife).

| Parameter                                     | Inhalt                                                                     |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| `provider`, `region`, `serverType`, `osImage` | IDs aus den Optionen                                                       |
| `addons`                                      | Add-on-IDs, durch Komma getrennt                                           |
| `addonConfigs`                                | Auswahl für Bestellfelder, `<addonId>.<FELD>.<Wert>`, durch Komma getrennt |

Der Mandant wird über `X-Tenant` gewählt (Standard `default`). Es werden weder Geheimnisse der Provider noch interne Margen ausgegeben.

Hat ein Tarif `allowCustomerServerTypeSelection` und mehrere `allowedServerTypes` (oder eine leere Liste), enthält jedes Angebot optional **`totalPriceFrom`** (niedrigster Kundenpreis über alle zulässigen Typen). **`totalPrice`** bleibt der Gesamtpreis für den Standard-Servertyp des Tarifs. Der Vergleich für den günstigsten Tarif verwendet `totalPriceFrom ?? totalPrice`.

Beide Endpoints akzeptieren **`?currency=`** (bekannter ISO-4217-Code, ohne Beachtung der Groß-/Kleinschreibung; unbekannte Codes: 400). Ohne diesen Parameter sind die Preise in der Standard-Kundenwährung des Mandanten (`BILLING_DEFAULT_CURRENCY`, EUR, wenn nicht gesetzt), sodass EUR-Mandanten genau die bisherige Antwort plus `currency: "EUR"` erhalten. Die Preise sind die expliziten Tarifpreise in dieser Währung, sonst der EUR-Preis zum EZB-Kurs; Angebote ohne beides haben `totalPrice` / `totalGross` `null` und `priceUnavailable: true` (der Endpoint für den günstigsten Tarif bevorzugt Angebote mit Preis).

Die Landingpages von Decabill (Startseite, Preise, Cloud) zeigen neben den Preisen eine **Währungsauswahl**: Die Wahl des Besuchers wird im Browser gespeichert (`localStorage`), ein `?currency=` in der Seiten-URL hat Vorrang (und wird gemerkt), und ohne Auswahl erscheinen die Preise in der Standardwährung des Mandanten. Preise ohne Kurs zeigen „In dieser Währung nicht verfügbar“.

### Portalpreise in der Kundenwährung

Kunden sehen Katalogpreise in ihrer **Abrechnungswährung** (siehe [Kundenprofile: Abrechnungswährung](./customer-profiles.md#abrechnungswährung)): `GET /service-plans` (`customerPrice`, Zähler-Einzelpreise), `GET /service-plans/{id}/addons` (`basePrice`, `periodPrice`, Zähler), `GET /service-plans/{id}/meters`, Servertypen mit `planId` (`customerPrice`) und `POST /pricing/preview` enthalten `currency` und werden wie Bestellungen bepreist: expliziter Preis in der Währung, sonst aus EUR abgeleitet (ein Live-Servertyppreis wird immer abgeleitet). Elemente ohne Preis in der Währung werden markiert (`priceUnavailable`, Add-on-Zeilen der Vorschau `unavailable`, Beträge `null`); die Konsole zeigt „In Ihrer Währung nicht verfügbar“ und lässt den Kunden sie nicht bestellen. Abonnements haben eine eigene `currency` (`periodTotalPrice` in dieser Währung). Admins, Manager und der API-Schlüssel erhalten an den Katalog-Endpoints weiterhin die kanonischen EUR-Preise; die Preisvorschau verwendet immer die Abrechnungswährung des bestellenden Benutzers. EUR-Kunden sehen genau die bisherigen Preise (ohne Kursabfrage).

## Verfügbarkeit und Preise

Vor der Bestellung:

- `POST /availability/check` - Konfiguration gegen die Kapazität des Providers prüfen
- `POST /availability/alternatives` - Alternativen vorschlagen, wenn nichts verfügbar ist
- `POST /pricing/preview` - Voraussichtlicher Gesamtpreis für Tarif und Konfiguration

### Interne Preise

Basispreise, Margen, Provider-Preise (Einkaufspreise) von Servertypen und die Artikel pro Periode eines Tarifs sind intern: Nur Admins (und der statische API-Schlüssel) erhalten sie. Kunden erhalten stattdessen vom Server berechnete Netto-Endpreise:

- `GET /service-plans` und `GET /service-plans/{id}`: `customerPrice` (Basispreis plus Margen); `basePrice`, `marginPercent`, `marginFixed` und `inventoryArticles` entfallen.
- `GET /service-types/providers/{providerId}/server-types?planId=`: `customerPrice` pro Servertyp; `priceMonthly` / `priceHourly` entfallen.
- `POST /pricing/preview`: nur Summen, ohne `basePrice` und Margen.
- Angebotsdetails für Kunden: `pricingSnapshot` der Tarifpositionen ohne Basispreis und Margen, Artikelpositionen ohne Artikel-ID.

## Admin-Oberfläche

Die Billing Console bietet Verwaltungsrouten für Servicetypen und Tarife. Die Provider-Auswahl und die dynamischen Konfigurationsfelder werden von `GET /service-types/providers` und den Servertyp-Endpoints gesteuert.

Die Seite **Anbieter** hat zwei Tabs:

| Tab    | Route                           | Inhalt                                                                                     |
| ------ | ------------------------------- | ------------------------------------------------------------------------------------------ |
| Tarife | `/administration/service-types` | Servicetypen mit ihren Providern und Anbieter-Standardwerten (wie bisher)                  |
| DNS    | `/administration/dns-zones`     | DNS-Zonen (Plattform und Kunde), die Hostnamen-Zone und die Tarife, die eine Zone anbieten |

### DNS-Zonen in Tarifen

Eine Plattformzone, die Kunden-Subdomains erlaubt, kann im Tab DNS in Tarifen angeboten werden (pro Tarif mit dem Label-Modus `generated`, `custom` oder `custom_or_generated`). Services eines solchen Tarifs erhalten Subdomains der Zone, sobald das Add-on [DNS](./dns-manager.md) für sie aktiv ist; bieten Sie das Add-on wie gewohnt in den Add-on-Listen des Tarifs an. Plattformweite Zugangsdaten der Provider (Cloud- und DNS-Provider) hinterlegen Sie unter **Administration → Einstellungen → Anbieter**; Servicetypen können die Zugangsdaten der Cloud-Provider weiterhin überschreiben (siehe [Anbieter-Standardwerte](#anbieter-standardwerte-plattform-zugangsdaten)).

Die Karte **DNS-Konten von Kunden** (`customerDnsAccountMode`: `prohibited`, `optional`, `required`) legt fest, ob eigene Domains der Services im eigenen Konto des Kunden bei einem DNS-Provider liegen dürfen oder müssen, siehe [DNS: Eigene DNS-Konten](./dns-manager.md#eigene-dns-konten).

## Architektur

```mermaid
flowchart LR
    Admin[Admin-Konsole] --> API[Billing Manager]
    Public[Öffentliche Website] --> API
    API --> Registry[ProviderRegistryService]
    Registry --> Hetzner[Hetzner API]
    Registry --> DO[DigitalOcean API]
    Registry --> Clouds["APIs von Vultr, Linode, AWS, Azure und dataforest"]
    Registry --> Plugins[Dynamische Metadaten-Plugins]
    API --> DB[(PostgreSQL)]
    DB --> ST[Servicetypen]
    DB --> SP[Tarife]
```

## Weiterführende Dokumentation

- **[Abonnements](./subscriptions.md)** Bestellungen auf Basis von Tarifen
- **[Server-Bereitstellung](./server-provisioning.md)** Bereitstellungsverhalten der Provider
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md)** Zusätzliche Provider und UI-Metadaten
- **[Skripte](./scripts.md)** Eigene Servicevorlagen
- **[Betriebssystemwahl durch Kunden](./customer-os-image-selection.md)** Betriebssystem-Images, Kompatibilitätslisten und Regeln für Tarife
- **[DNS](./dns-manager.md)** DNS-Zonen und Angebote in Tarifen
- **[Mandantenfähigkeit](./multi-tenancy.md)** mandantenbezogener Katalog

---

_DTO-Schemas finden Sie in der [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)._
