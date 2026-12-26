import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/** Dunning notice and collection case file PDFs, default dunning levels. */
export const DUNNING_MESSAGES: LanguageMessageCatalogs = {
  en: {
    // Shared labels
    'dunning.invoice': 'Invoice',
    'dunning.invoiceDate': 'Invoice date',
    'dunning.payBy': 'Pay by',
    'dunning.amount': 'Amount',
    'dunning.amountDue': 'Amount due',
    'dunning.date': 'Date',
    'dunning.vatId': 'VAT: {vatId}',

    // Dunning notice PDF
    'dunning.notice.noticeNumber': 'Notice number',
    'dunning.notice.noticeDate': 'Notice date',
    'dunning.notice.originallyDue': 'Originally due',
    'dunning.notice.from': 'From',
    'dunning.notice.to': 'To',
    'dunning.notice.item': 'Item',
    'dunning.notice.details': 'Details',
    'dunning.notice.outstandingInvoiceAmount': 'Outstanding invoice amount',
    'dunning.notice.openCharges': 'Open charges',
    'dunning.notice.defaultInterest': 'Default interest',
    'dunning.notice.period': 'Period',
    'dunning.notice.days': 'Days',
    'dunning.notice.principal': 'Principal',
    'dunning.notice.ratePerAnnum': 'Rate p.a.',
    'dunning.notice.interest': 'Interest',
    'dunning.notice.periodRange': '{from} to {to}',
    'dunning.notice.paymentDetails': 'Payment details',
    'dunning.notice.bank': 'Bank',
    'dunning.notice.iban': 'IBAN',
    'dunning.notice.bic': 'BIC',
    'dunning.notice.paymentReference': 'Payment reference',
    'dunning.notice.qrAlt': 'SEPA payment QR code',
    'dunning.notice.qrCaption': 'Scan with your banking app (GiroCode)',

    // Dunning notice rows
    'dunning.row.invoice': 'Invoice {number}',
    'dunning.row.invoiceDetails': 'Invoice total {total}, outstanding',
    'dunning.row.defaultInterest': 'Default interest',
    'dunning.row.interestSince': 'Since {date}',
    'dunning.row.interestAccrued': 'Accrued',
    'dunning.row.flatFee': 'Flat fee (§ 288 (5) BGB)',
    'dunning.row.flatFeeDetails': 'Business debtors in default',
    'dunning.row.costs': 'Dunning costs',
    'dunning.row.costsDetails': 'Documented material and postage costs',
    'dunning.row.chargesSettled': 'Charges paid or waived',

    // Legal basis of the default interest
    'dunning.interestBasis.de_bgb_288':
      'Default interest under § 288 BGB: base rate (§ 247 BGB) plus 5 percentage points (consumers) or 9 percentage points (businesses), actual days / 365.',
    'dunning.interestBasis.eu_late_payment':
      'Statutory interest for late payment (Directive 2011/7/EU): ECB reference rate plus 8 percentage points, actual days / 365.',
    'dunning.interestBasis.fixed': 'Agreed default interest rate, actual days / 365.',

    // Collection case file PDF
    'dunning.caseFile.title': 'Collection case file',
    'dunning.caseFile.caseNumber': 'Case number',
    'dunning.caseFile.handedOver': 'Handed over',
    'dunning.caseFile.dueDate': 'Due date',
    'dunning.caseFile.defaultSince': 'In default since',
    'dunning.caseFile.creditor': 'Creditor',
    'dunning.caseFile.debtor': 'Debtor',
    'dunning.caseFile.debtorBusiness': 'Business customer',
    'dunning.caseFile.debtorConsumer': 'Consumer',
    'dunning.caseFile.invoiceTotal': 'Invoice total',
    'dunning.caseFile.outstandingPrincipal': 'Outstanding principal',
    'dunning.caseFile.openCharges': 'Open dunning charges',
    'dunning.caseFile.claim': 'Claim',
    'dunning.caseFile.history': 'Dunning history',
    'dunning.caseFile.notice': 'Notice',
    'dunning.caseFile.level': 'Level',
    'dunning.caseFile.sent': 'Sent',
    'dunning.caseFile.sentOn': '{date} ({channel})',
    'dunning.caseFile.notSent': 'not sent',
    'dunning.caseFile.settlements': 'Payments and credits',
    'dunning.caseFile.type': 'Type',
    'dunning.caseFile.enclosed': 'Enclosed: the invoice and every dunning notice listed above.',
    'dunning.caseFile.flatFeeNote':
      'The flat fee of {amount} (§ 288 (5) BGB) is to be offset against the costs of legal pursuit.',
    'dunning.caseFile.flatFeeNoteConverted':
      'The flat fee of {amount} (equivalent of {eurAmount}, § 288 (5) BGB) is to be offset against the costs of legal pursuit.',

    // Delivery channels of notices
    'dunning.channel.email': 'email',
    'dunning.channel.letter': 'letter',
    'dunning.channel.manual': 'manual',

    // Settlement types
    'dunning.settlement.payment': 'Payment',
    'dunning.settlement.payment_reversal': 'Payment reversal',
    'dunning.settlement.credit': 'Credit',
    'dunning.settlement.refund': 'Refund',
    'dunning.settlement.write_off': 'Write-off',
    'dunning.settlement.write_off_reversal': 'Write-off taken back',
    'dunning.settlement.discount': 'Cash discount',
    'dunning.settlement.credit_transfer_in': 'Customer credit applied',
    'dunning.settlement.credit_transfer_out': 'Credit moved to another invoice',
    'dunning.settlement.default_interest': 'Default interest collected',
    'dunning.settlement.dunning_charge': 'Dunning charges collected',
    'dunning.settlement.interest_reversal': 'Default interest reversed',
    'dunning.settlement.dunning_charge_reversal': 'Dunning charges reversed',

    // Built-in dunning levels
    'dunning.defaultLevel.1.name': 'Payment reminder',
    'dunning.defaultLevel.1.introText':
      'We could not find a payment for the invoice listed below yet. This may simply have been overlooked. Please transfer the amount due by the deadline stated.',
    'dunning.defaultLevel.1.closingText': 'If you have already paid in the meantime, please disregard this reminder.',
    'dunning.defaultLevel.2.name': 'Dunning notice',
    'dunning.defaultLevel.2.introText':
      'Despite our payment reminder, the invoice listed below is still unpaid. Please transfer the amount due, including the charges listed, by the deadline stated.',
    'dunning.defaultLevel.2.closingText': 'If you have already paid in the meantime, please disregard this notice.',
    'dunning.defaultLevel.3.name': 'Final notice',
    'dunning.defaultLevel.3.introText':
      'The invoice listed below remains unpaid despite our reminders. This is our final notice before we take further steps.',
    'dunning.defaultLevel.3.closingText':
      'If we do not receive the amount due by the deadline, we will hand the claim over to a collection agency without further notice. This causes additional costs for you.',
  },
  de: {
    'dunning.invoice': 'Rechnung',
    'dunning.invoiceDate': 'Rechnungsdatum',
    'dunning.payBy': 'Zahlbar bis',
    'dunning.amount': 'Betrag',
    'dunning.amountDue': 'Fälliger Betrag',
    'dunning.date': 'Datum',
    'dunning.vatId': 'USt-IdNr.: {vatId}',

    'dunning.notice.noticeNumber': 'Mahnungsnummer',
    'dunning.notice.noticeDate': 'Datum der Mahnung',
    'dunning.notice.originallyDue': 'Ursprünglich fällig',
    'dunning.notice.from': 'Von',
    'dunning.notice.to': 'An',
    'dunning.notice.item': 'Position',
    'dunning.notice.details': 'Details',
    'dunning.notice.outstandingInvoiceAmount': 'Offener Rechnungsbetrag',
    'dunning.notice.openCharges': 'Offene Nebenforderungen',
    'dunning.notice.defaultInterest': 'Verzugszinsen',
    'dunning.notice.period': 'Zeitraum',
    'dunning.notice.days': 'Tage',
    'dunning.notice.principal': 'Hauptforderung',
    'dunning.notice.ratePerAnnum': 'Zinssatz p. a.',
    'dunning.notice.interest': 'Zinsen',
    'dunning.notice.periodRange': '{from} bis {to}',
    'dunning.notice.paymentDetails': 'Zahlungsinformationen',
    'dunning.notice.bank': 'Bank',
    'dunning.notice.iban': 'IBAN',
    'dunning.notice.bic': 'BIC',
    'dunning.notice.paymentReference': 'Verwendungszweck',
    'dunning.notice.qrAlt': 'QR-Code für die SEPA-Überweisung',
    'dunning.notice.qrCaption': 'Mit Ihrer Banking-App scannen (GiroCode)',

    'dunning.row.invoice': 'Rechnung {number}',
    'dunning.row.invoiceDetails': 'Rechnungsbetrag {total}, offen',
    'dunning.row.defaultInterest': 'Verzugszinsen',
    'dunning.row.interestSince': 'Seit {date}',
    'dunning.row.interestAccrued': 'Aufgelaufen',
    'dunning.row.flatFee': 'Pauschale nach § 288 Abs. 5 BGB',
    'dunning.row.flatFeeDetails': 'Unternehmerische Schuldner im Verzug',
    'dunning.row.costs': 'Mahngebühren',
    'dunning.row.costsDetails': 'Nachgewiesene Material- und Portokosten',
    'dunning.row.chargesSettled': 'Bezahlte oder erlassene Nebenforderungen',

    'dunning.interestBasis.de_bgb_288':
      'Verzugszinsen nach § 288 BGB: Basiszinssatz (§ 247 BGB) zuzüglich 5 Prozentpunkten (Verbraucher) bzw. 9 Prozentpunkten (Unternehmer), tatsächliche Tage / 365.',
    'dunning.interestBasis.eu_late_payment':
      'Gesetzliche Verzugszinsen (Richtlinie 2011/7/EU): Referenzzinssatz der EZB zuzüglich 8 Prozentpunkten, tatsächliche Tage / 365.',
    'dunning.interestBasis.fixed': 'Vereinbarter Verzugszinssatz, tatsächliche Tage / 365.',

    'dunning.caseFile.title': 'Forderungsaufstellung (Inkasso)',
    'dunning.caseFile.caseNumber': 'Aktenzeichen',
    'dunning.caseFile.handedOver': 'Übergeben am',
    'dunning.caseFile.dueDate': 'Fällig am',
    'dunning.caseFile.defaultSince': 'In Verzug seit',
    'dunning.caseFile.creditor': 'Gläubiger',
    'dunning.caseFile.debtor': 'Schuldner',
    'dunning.caseFile.debtorBusiness': 'Geschäftskunde (Unternehmer)',
    'dunning.caseFile.debtorConsumer': 'Verbraucher',
    'dunning.caseFile.invoiceTotal': 'Rechnungsbetrag',
    'dunning.caseFile.outstandingPrincipal': 'Offene Hauptforderung',
    'dunning.caseFile.openCharges': 'Offene Mahngebühren und Verzugszinsen',
    'dunning.caseFile.claim': 'Gesamtforderung',
    'dunning.caseFile.history': 'Mahnverlauf',
    'dunning.caseFile.notice': 'Mahnung',
    'dunning.caseFile.level': 'Mahnstufe',
    'dunning.caseFile.sent': 'Versendet',
    'dunning.caseFile.sentOn': '{date} ({channel})',
    'dunning.caseFile.notSent': 'nicht versendet',
    'dunning.caseFile.settlements': 'Zahlungen und Gutschriften',
    'dunning.caseFile.type': 'Art',
    'dunning.caseFile.enclosed': 'Anlagen: die Rechnung und alle oben aufgeführten Mahnungen.',
    'dunning.caseFile.flatFeeNote':
      'Die Pauschale von {amount} (§ 288 Abs. 5 BGB) ist auf die Kosten der Rechtsverfolgung anzurechnen.',
    'dunning.caseFile.flatFeeNoteConverted':
      'Die Pauschale von {amount} (Gegenwert von {eurAmount}, § 288 Abs. 5 BGB) ist auf die Kosten der Rechtsverfolgung anzurechnen.',

    'dunning.channel.email': 'E-Mail',
    'dunning.channel.letter': 'Brief',
    'dunning.channel.manual': 'manuell',

    'dunning.settlement.payment': 'Zahlung',
    'dunning.settlement.payment_reversal': 'Rückbuchung einer Zahlung',
    'dunning.settlement.credit': 'Gutschrift',
    'dunning.settlement.refund': 'Erstattung',
    'dunning.settlement.write_off': 'Abschreibung',
    'dunning.settlement.write_off_reversal': 'Zurückgenommene Abschreibung',
    'dunning.settlement.discount': 'Skonto',
    'dunning.settlement.credit_transfer_in': 'Verrechnetes Kundenguthaben',
    'dunning.settlement.credit_transfer_out': 'Auf eine andere Rechnung übertragenes Guthaben',
    'dunning.settlement.default_interest': 'Vereinnahmte Verzugszinsen',
    'dunning.settlement.dunning_charge': 'Vereinnahmte Mahngebühren',
    'dunning.settlement.interest_reversal': 'Stornierte Verzugszinsen',
    'dunning.settlement.dunning_charge_reversal': 'Stornierte Mahngebühren',

    'dunning.defaultLevel.1.name': 'Zahlungserinnerung',
    'dunning.defaultLevel.1.introText':
      'Für die unten aufgeführte Rechnung konnten wir bisher keinen Zahlungseingang feststellen. Möglicherweise ist dies Ihrer Aufmerksamkeit entgangen. Bitte überweisen Sie den fälligen Betrag bis zur angegebenen Frist.',
    'dunning.defaultLevel.1.closingText':
      'Sollten Sie die Zahlung zwischenzeitlich geleistet haben, betrachten Sie diese Erinnerung bitte als gegenstandslos.',
    'dunning.defaultLevel.2.name': 'Mahnung',
    'dunning.defaultLevel.2.introText':
      'Trotz unserer Zahlungserinnerung ist die unten aufgeführte Rechnung weiterhin unbezahlt. Bitte überweisen Sie den fälligen Betrag einschließlich der aufgeführten Nebenforderungen bis zur angegebenen Frist.',
    'dunning.defaultLevel.2.closingText':
      'Sollten Sie die Zahlung zwischenzeitlich geleistet haben, betrachten Sie diese Mahnung bitte als gegenstandslos.',
    'dunning.defaultLevel.3.name': 'Letzte Mahnung',
    'dunning.defaultLevel.3.introText':
      'Die unten aufgeführte Rechnung ist trotz unserer Mahnungen weiterhin unbezahlt. Dies ist unsere letzte Mahnung, bevor wir weitere Schritte einleiten.',
    'dunning.defaultLevel.3.closingText':
      'Sollte der fällige Betrag nicht fristgerecht bei uns eingehen, übergeben wir die Forderung ohne weitere Ankündigung an ein Inkassounternehmen. Dadurch entstehen Ihnen zusätzliche Kosten.',
  },
};
