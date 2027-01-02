/** What the page of a document says. */
export type DocumentDetailTexts = Readonly<
  Record<
    | 'voidReasonLabel'
    | 'backLabel'
    | 'saveLabel'
    | 'unsavedLabel'
    | 'sendLabel'
    | 'sendTitle'
    | 'sendMessage'
    | 'voidLabel'
    | 'voidTitle'
    | 'voidMessage'
    | 'deleteLabel'
    | 'deleteTitle'
    | 'deleteMessage'
    | 'contentPdfLabel'
    | 'signedPdfLabel'
    | 'emailCopyLabel'
    | 'letterCopyLabel'
    | 'printLabel'
    | 'printQueuedText'
    | 'signLabel'
    | 'signHint'
    | 'suggestCustomerText'
    | 'addCustomerLabel'
    | 'problemsTitle'
    | 'tabsLabel'
    | 'contentTab'
    | 'partiesTab'
    | 'linksTab'
    | 'settingsTab'
    | 'activityTab'
    | 'downloadFailedText'
    | 'splitLabel',
    string
  >
>;
