import { DECABILL_BILLING_STACK_DIR } from '../constants/decabill-billing.constants';

const DECABILL_BILLING_UPDATE_LOG = '/var/log/decabill-billing-update.log';

/**
 * Builds the shell command to pull latest Decabill billing images on a provisioned host.
 */
export function buildDecabillBillingUpdateCommand(): string {
  return `log() { echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a ${DECABILL_BILLING_UPDATE_LOG}; }; log "Starting update"; cd ${DECABILL_BILLING_STACK_DIR} && docker compose up -d --pull=always 2>&1 | tee -a ${DECABILL_BILLING_UPDATE_LOG} || { log "ERROR: Update failed"; exit 1; }; log "Update completed"`;
}
