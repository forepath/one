<!-- nav: Betriebssystemwahl durch Kunden -->

# Betriebssystemwahl durch Kunden

## Zweck

Bereitgestellte Server (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) werden aus einem **Betriebssystem-Image** erstellt, das je Bestellung ermittelt wird. Tarife wählen ein Image vor, Admins können Kunden beim Checkout aus einer Liste von Images wählen lassen, und Skripte, Add-ons und integrierte Stacks geben an, auf welchen Images sie funktionieren, sodass Kunden nur funktionierende Kombinationen bestellen können. Nach der Bestellung steht das Image fest (gleiches Muster wie bei der [Provider-Auswahl durch Kunden](./customer-provider-selection.md) und der [Auswahl des Servertyps durch Kunden](../../../../libs/domains/decabill/backend/feature-billing-manager/docs/customer-server-type-selection.md)).

## Image-IDs

Images verwenden eine providerneutrale **kanonische ID** `<distribution>-<version>`, zum Beispiel `ubuntu-26.04` oder `debian-12`. Jeder Provider bildet sie auf seine eigene Image-Referenz ab (Hetzner `ubuntu-26.04`, DigitalOcean `ubuntu-26-04-x64`; bei AWS und Azure wird sie beim Anlegen des Servers je Region ermittelt); Tarife, Skripte und Add-ons speichern immer nur kanonische IDs.

Ist nichts anderes konfiguriert, erhalten Server **`ubuntu-26.04`**.

## Kataloge der Provider

`GET /service-types/providers/{providerId}/os-images?serviceTypeId=` (Scope `catalog:read`) listet die Images, die ein Provider anbietet: `id`, `providerImage`, `distribution`, `version`, `label` (z. B. „Ubuntu 26.04“), `architectures` (`x86`, `arm`) und optional `regions`.

- `GET /service-types/providers` kennzeichnet Provider mit Image-Katalog mit `supportsOsImageSelection: true` (alle eingebauten Provider). Andere Provider liefern eine leere Liste und stellen ihr eigenes Standard-Image bereit.
- AWS bietet Ubuntu 22.04, 24.04 und 26.04 sowie Debian 12 und 13, Azure dasselbe ohne Debian 12. Die Enterprise-Linux-Images gibt es bei den anderen eingebauten Providern; bei dataforest sind es die Images, die der Live-Katalog aufführt.
- Veraltete (deprecated) Images werden nie angeboten. Servertypen tragen `architecture`, sodass nur Images wählbar sind, die es für den gewählten Servertyp (und die Region) gibt.
- Kataloge werden für `PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS` zwischengespeichert (Standard 86400); der Cache-Schlüssel enthält eine Formatversion, sodass eine geänderte ID-Zuordnung direkt nach einem Upgrade gilt. Ist die Provider-API nicht erreichbar, wird ein statischer Katalog mit Ubuntu 22.04, 24.04 und 26.04 verwendet und nur für 5 Minuten zwischengespeichert.

## Kompatibilitätslisten

Skripte, Add-ons und integrierte Stacks haben `compatibleOsImages`. Jeder Eintrag hat eine dieser Formen:

| Form              | Beispiele                                                                  |
| ----------------- | -------------------------------------------------------------------------- |
| Exakte ID         | `ubuntu-26.04`, `debian-12`                                                |
| Glob              | `ubuntu-*`, `ubuntu-2?.04` (`*` beliebige Zeichen, `?` genau ein Zeichen)  |
| Versionsvergleich | `ubuntu>=24.04`, `debian>12`, `ubuntu<26.04`, `ubuntu<=26.04`, `debian=12` |

- Ein Image ist kompatibel, wenn es zu mindestens einem Eintrag passt; eine **leere Liste bedeutet: jedes Image**.
- Versionen werden numerisch je Segment verglichen (`22.04` < `24.04` < `26.04`) und nur innerhalb der genannten Distribution.
- Höchstens 32 Einträge mit je 64 Zeichen; Einträge werden kleingeschrieben gespeichert. Ungültige Einträge werden mit 400 abgelehnt.
- Die eingebaute Bereitstellung (Server ohne Bereitstellung und die integrierten Stacks Agenstra Controller, Agenstra Manager und Decabill Billing) funktioniert auf `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (Ubuntu, Debian, Rocky Linux, AlmaLinux, CentOS Stream; siehe [Server-Bereitstellung](./server-provisioning.md)). Das ist im Code festgelegt und wird schreibgeschützt angezeigt. Das integrierte Add-on Container Manager wird mit derselben Liste angelegt. Die Images von DigitalOcean werden auf dieselben IDs wie bei Hetzner abgebildet (`rockylinux-9-x64` ist `rocky-9`, `almalinux-9-x64` ist `alma-9`, `centos-stream-9-x64` ist `centos-stream-9`), sodass ein Muster alle Provider abdeckt.

## Felder des Tarifs

| Feld                                       | Bedeutung                                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `allowCustomerOsImageSelection`            | Bei true darf der Checkout `requestedConfig.osImage` senden                                                |
| `allowedOsImages`                          | Kanonische IDs, die Kunden wählen dürfen; leer = jedes Image des Provider-Katalogs. Wird ohne Flag geleert |
| `providerConfigDefaults.osImage`           | Standard-Image des Tarifs (beim Checkout vorausgewählt, verwendet, wenn Kunden nicht wählen können)        |
| `providerConfigDefaults.osImageByProvider` | Standard-Image je Provider (`{ [providerId]: imageId }`), wenn der Tarif mehrere Provider anbietet         |

Regeln:

- Nicht zulässig für Tarife ohne Servicetyp; das Flag erfordert einen Provider des Tarifs mit Image-Katalog (sonst 400).
- Beim Speichern muss jede Bereitstellungsoption des Tarifs (mit den Pflicht-Add-ons des Tarifs und den Pflicht-Unter-Add-ons der Option) je Provider mindestens ein Image übrig lassen, und das Standard-Image muss vom Provider angeboten werden, erlaubt sein und zu mindestens einer Option passen. Andernfalls wird der Tarif mit 400 und dem Namen der Option abgelehnt. Das Standard-Image ist eine Vorgabe: Optionen, zu denen es nicht passt, wählen ihr neuestes kompatibles Image vor.
- Das Einschränken der Kompatibilitätsliste eines Skripts oder Add-ons wird mit 400 abgelehnt, wenn ein aktiver Tarif danach kein nutzbares Image mehr hätte.
- `osImage` und `osImageByProvider` sind für Kunden zur Vorauswahl sichtbar, die Image-Referenz des Providers nie.

Webhook (Katalog, keine E-Mail-Vorlage): `service_plan.allowed_os_images_changed`.

## Bestell-API (`POST /subscriptions`)

1. Ist `allowCustomerOsImageSelection` false, wird `osImage` aus `requestedConfig` entfernt, und der Server wählt das Image.
2. Wählbar sind: Provider-Katalog (passend zu Architektur des Servertyps und Region) ∩ `allowedOsImages` des Tarifs (bei aktivem Flag; leer = alle) ∩ Kompatibilität der Bereitstellungsoption ∩ Kompatibilität **jedes** gewählten Add-ons (einschließlich Pflicht-Add-ons und ihrer Unter-Add-ons).
3. Ein angefragtes Image muss in dieser Menge liegen. Ohne Angabe wird das Standard-Image des Tarifs für den Provider vorausgewählt; ist es nicht wählbar, das neueste Image derselben Distribution, danach das neueste Ubuntu-Image.
4. Abgelehnte Bestellungen (400): `No operating system image is compatible with the selected add-ons: <names>`, `The selected add-ons are not compatible with Ubuntu 24.04: <names>`, `osImage "<id>" is not available for this plan`.
5. Das ermittelte Image und seine Provider-Referenz werden im Konfigurations-Snapshot der Abonnementposition gespeichert (für Kunden nicht sichtbar); Clients können keine Provider-Referenz senden.

Checkout aus dem Warenkorb und angenommene Angebote verwenden dieselben Regeln. Die Preise hängen nicht vom Image ab.

## Nach der Bestellung

- **Bereitstellung** erstellt den Server aus dem gespeicherten Image. Server, die vor dieser Funktion bereitgestellt wurden, sind als `ubuntu-22.04` erfasst.
- **Serverinformationen** zeigen das Image (`metadata.osImage`, `metadata.osImageName`).
- **Konfigurationsänderung**: Das Image lässt sich nicht ändern. Die Antwort zur Berechtigung enthält `currentOsImage`, und es werden nur dazu passende Add-ons angeboten.
- **Nachbestellungen** ermitteln das Image bei der Wiederholung mit den aktuellen Regeln des Tarifs neu.

## Billing Console

Admins legen das Standard-Image, das Flag für die Kundenauswahl und die erlaubten Images im Tarifeditor fest, die Kompatibilitätslisten an Skripten und Add-ons. Erlaubt der Tarif es, bietet der Bestellassistent die wählbaren Images (neueste zuerst) für den gewählten Provider, Servertyp, die Bereitstellungsoption und die Add-ons an.

## Weiterführende Dokumentation

- [Servicetypen und Tarife](./service-types-and-plans.md#betriebssystemwahl-durch-kunden)
- [Skripte](./scripts.md), [Add-ons](./addons.md)
- [Server-Bereitstellung](./server-provisioning.md), [Konfigurationsänderung von Abonnements](./subscription-config-change.md)
- [Hinweise zum Backend](../../../../libs/domains/decabill/backend/feature-billing-manager/docs/customer-os-image-selection.md)
