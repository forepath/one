import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/**
 * Messages of the identity emails (confirmation, password reset, login 2FA, backup codes) and of the shared email
 * layout. Products that render these templates pass this catalog (merged with their own) to the notifications module.
 */
export const IDENTITY_EMAIL_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'email.layout.vatIdLabel': 'VAT:',
    'identity.emailConfirmation.subject': 'Confirm your email',
    'identity.emailConfirmation.title': 'Confirm your email',
    'identity.emailConfirmation.intro': 'Please confirm your email using the following code:',
    'identity.emailConfirmation.hint':
      'Enter this code on the confirmation page. The code will expire when you confirm.',
    'identity.emailConfirmation.closedPage':
      'Closed that page already? Sign in again with this email address — we will take you back to the confirmation page so you can enter the code. You can also open the confirmation page yourself and enter your email address together with this code.',
    'identity.passwordReset.subject': 'Reset your password',
    'identity.passwordReset.title': 'Reset your password',
    'identity.passwordReset.intro': 'You requested a password reset. Use the following code to reset your password:',
    'identity.passwordReset.hint': 'Enter this code on the reset password page. This code expires in 1 hour.',
    'identity.login2fa.subject': 'Your login verification code',
    'identity.login2fa.title': 'Login verification',
    'identity.login2fa.intro': 'Use the following code to finish signing in:',
    'identity.login2fa.hint': 'Enter this code on the login verification page. The code expires shortly.',
    'identity.login2fa.notYou':
      'If you did not try to sign in, you can ignore this email. Your password was not changed.',
    'identity.backupCodeUsed.subject': 'A backup code was used',
    'identity.backupCodeUsed.title': 'A backup code was used',
    'identity.backupCodeUsed.intro':
      'One of your two-factor backup codes was just used to confirm a sign-in or a security change.',
    'identity.backupCodeUsed.remainingLabel': 'Backup codes left:',
    'identity.backupCodeUsed.hint':
      'Each code works once. When only a few are left, create new codes in your security settings.',
    'identity.backupCodes.notYou': 'If this was not you, change your password right away and create new backup codes.',
    'identity.backupCodesRotated.subject': 'New backup codes created',
    'identity.backupCodesRotated.title': 'New backup codes created',
    'identity.backupCodesRotated.intro':
      'New two-factor backup codes were created for your account. Your previous backup codes no longer work.',
  },
  de: {
    'email.layout.vatIdLabel': 'USt-IdNr.:',
    'identity.emailConfirmation.subject': 'Bestätigen Sie Ihre E-Mail-Adresse',
    'identity.emailConfirmation.title': 'Bestätigen Sie Ihre E-Mail-Adresse',
    'identity.emailConfirmation.intro': 'Bitte bestätigen Sie Ihre E-Mail-Adresse mit folgendem Code:',
    'identity.emailConfirmation.hint':
      'Geben Sie diesen Code auf der Bestätigungsseite ein. Der Code verfällt, sobald Sie bestätigen.',
    'identity.emailConfirmation.closedPage':
      'Seite schon geschlossen? Melden Sie sich erneut mit dieser E-Mail-Adresse an, wir bringen Sie zurück zur Bestätigungsseite, damit Sie den Code eingeben können. Sie können die Bestätigungsseite auch selbst öffnen und Ihre E-Mail-Adresse zusammen mit diesem Code eingeben.',
    'identity.passwordReset.subject': 'Passwort zurücksetzen',
    'identity.passwordReset.title': 'Passwort zurücksetzen',
    'identity.passwordReset.intro':
      'Sie haben das Zurücksetzen Ihres Passworts angefordert. Verwenden Sie dazu folgenden Code:',
    'identity.passwordReset.hint':
      'Geben Sie diesen Code auf der Seite zum Zurücksetzen des Passworts ein. Der Code ist 1 Stunde gültig.',
    'identity.login2fa.subject': 'Ihr Anmelde-Bestätigungscode',
    'identity.login2fa.title': 'Anmeldung bestätigen',
    'identity.login2fa.intro': 'Verwenden Sie folgenden Code, um die Anmeldung abzuschließen:',
    'identity.login2fa.hint':
      'Geben Sie diesen Code auf der Bestätigungsseite der Anmeldung ein. Der Code ist nur kurz gültig.',
    'identity.login2fa.notYou':
      'Wenn Sie sich nicht anmelden wollten, können Sie diese E-Mail ignorieren. Ihr Passwort wurde nicht geändert.',
    'identity.backupCodeUsed.subject': 'Ein Backup-Code wurde verwendet',
    'identity.backupCodeUsed.title': 'Ein Backup-Code wurde verwendet',
    'identity.backupCodeUsed.intro':
      'Einer Ihrer Backup-Codes für die Zwei-Faktor-Anmeldung wurde soeben verwendet, um eine Anmeldung oder eine Sicherheitsänderung zu bestätigen.',
    'identity.backupCodeUsed.remainingLabel': 'Verbleibende Backup-Codes:',
    'identity.backupCodeUsed.hint':
      'Jeder Code funktioniert nur einmal. Wenn nur noch wenige übrig sind, erstellen Sie in Ihren Sicherheitseinstellungen neue Codes.',
    'identity.backupCodes.notYou':
      'Wenn Sie das nicht waren, ändern Sie sofort Ihr Passwort und erstellen Sie neue Backup-Codes.',
    'identity.backupCodesRotated.subject': 'Neue Backup-Codes erstellt',
    'identity.backupCodesRotated.title': 'Neue Backup-Codes erstellt',
    'identity.backupCodesRotated.intro':
      'Für Ihr Konto wurden neue Backup-Codes für die Zwei-Faktor-Anmeldung erstellt. Ihre bisherigen Backup-Codes funktionieren nicht mehr.',
  },
};
