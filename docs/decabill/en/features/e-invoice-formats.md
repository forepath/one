<!-- nav: E-Invoice Formats -->

# E-invoice formats

Every issued invoice is a hybrid **Factur-X / ZUGFeRD** PDF (PDF/A-3 with embedded CII XML). In addition, Decabill can produce the structured invoice in other internationally accepted EN 16931 formats. The format is chosen per invoice from the **customer's override** or the **issuer default** and stored on the invoice when it is issued.

| Format id           | Standard                                     | Syntax  | Embedded in the PDF     | Notes                                            |
| ------------------- | -------------------------------------------- | ------- | ----------------------- | ------------------------------------------------ |
| `factur-x-en16931`  | Factur-X 1.0 / ZUGFeRD 2.x, profile EN 16931 | CII     | yes (EN 16931)          | Default                                          |
| `factur-x-basic`    | Factur-X / ZUGFeRD BASIC                     | CII     | yes (BASIC)             |                                                  |
| `factur-x-extended` | Factur-X / ZUGFeRD EXTENDED                  | CII     | yes (EXTENDED)          |                                                  |
| `xrechnung-cii`     | XRechnung 3.0 (German CIUS)                  | CII     | yes (XRECHNUNG profile) | Needs a buyer reference (BT-10, e.g. Leitweg-ID) |
| `xrechnung-ubl`     | XRechnung 3.0                                | UBL 2.1 | EN 16931 CII            | Needs a buyer reference                          |
| `peppol-bis-3`      | Peppol BIS Billing 3.0                       | UBL 2.1 | EN 16931 CII            | Needs electronic addresses (EndpointID)          |
| `ubl-en16931`       | EN 16931                                     | UBL 2.1 | EN 16931 CII            |                                                  |

- **Issuer default**: `BILLING_EINVOICE_FORMAT`; when unset, Peppol BIS for issuers in BE, NL, LU, NO, SE, DK, FI, IE, otherwise Factur-X EN 16931.
- **Customer override** (admin customer profile): `einvoiceFormat`, `buyerReference` (BT-10, Leitweg-ID for German public buyers) and `einvoiceEndpoint` as `scheme:id` with a Peppol EAS code (e.g. `0088:4012345000009`, `0204:991-12345-67`). Without an explicit endpoint the VAT id is used with the country's EAS scheme, then the e-mail address (`EM`, XRechnung only). Customers can maintain their buyer reference and endpoint themselves.
- **Seller contact** (BG-6): `BILLING_ISSUER_CONTACT_NAME` (BT-41, person or department) and `BILLING_ISSUER_CONTACT_PHONE` (BT-42), with `BILLING_ISSUER_EMAIL` as BT-43. **XRechnung requires all three** (BR-DE-2/5/6/7); without them XRechnung files fail validation. CII writes the contact only when a name or phone is set, UBL writes the set values in the order name, telephone, e-mail, so issuers without a contact get the same files as before.
- **Download**: customers `GET /invoices/ref/:invoiceRefId/einvoice`, admins `GET /admin/billing/invoices/:id/einvoice` — the XML in the invoice's format, built from the frozen invoice data. Credit notes use the UBL `CreditNote` document.
- Every format carries the invoice's VAT breakdown per rate, the ISO 11649 **payment reference** (CII BT-83 `PaymentReference`, UBL `PaymentID`) and the SEPA payee account.
- Decabill creates the files; it does not transmit them over the Peppol network or national platforms (SDI, KSeF, Chorus Pro / PA).

## VAT accounting currency (BT-6 / BT-111)

When an invoice's currency (BT-5) differs from the issuer's VAT accounting currency, every format declares the VAT accounting currency (BT-6) and the invoice total VAT amount in it (BT-111):

- **VAT accounting currency** from the issuer country (`BILLING_ISSUER_COUNTRY`): EUR in euro countries (DE, AT, FR, NL, BE, ES, … and BG since 2026), the national currency for CH/LI (CHF), GB (GBP), NO (NOK), IS (ISK) and the EU members outside the euro (CZ, DK, HU, PL, RO, SE). For other issuer countries no BT-6 is written.
- **BT-111** is the invoice's total VAT converted at the rate of the invoice date (issue date; credit notes use the original invoice's date so they mirror it), latest ECB or manual rate of at most 14 days, rounded to cents.
- **CII**: `ram:TaxCurrencyCode` before `ram:InvoiceCurrencyCode`, and a second `ram:TaxTotalAmount currencyID="<BT-6>"` directly after the first one in the monetary summation. **UBL**: `cbc:TaxCurrencyCode` after `cbc:DocumentCurrencyCode`, and a second `cac:TaxTotal` with only `cbc:TaxAmount` in the VAT accounting currency (no subtotals).
- **Without a rate** at issue the document is still issued, without BT-6/BT-111 (both are optional in EN 16931), and a warning is logged. Add the rate (Accounting, exchange rates) and download the e-invoice again to get them: the standalone XML is built from the frozen invoice when downloaded, while the XML embedded in the archived PDF stays as issued.
- Invoices in the VAT accounting currency (EUR invoices of euro-country issuers) are unchanged.

## Customer references (BT-10 / BT-11 / BT-12 / BT-13)

| Business term                  | Source                                                                                       | CII                                | UBL                                    |
| ------------------------------ | -------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------- |
| BT-10 Buyer reference          | Document override, else the profile's `buyerReference` (XRechnung: else the order reference) | `ram:BuyerReference`               | `cbc:BuyerReference`                   |
| BT-11 Project reference        | Document `projectReference`                                                                  | `ram:SpecifiedProcuringProject`    | `cac:ProjectReference` (invoices only) |
| BT-12 Contract reference       | Document `contractReference`                                                                 | `ram:ContractReferencedDocument`   | `cac:ContractDocumentReference`        |
| BT-13 Purchase order reference | Document `orderReference`, else the subscription number (offers: the document number)        | `ram:BuyerOrderReferencedDocument` | `cac:OrderReference`                   |

See [Customer references](./customer-references.md).

## Related documentation

- [Invoices](./invoices.md)
- [Customer profiles](./customer-profiles.md)
- [Accounting](./accounting.md)
