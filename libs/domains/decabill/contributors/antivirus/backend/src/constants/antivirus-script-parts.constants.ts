import { ANTIVIRUS_HOST_CONFIG_DIR } from './antivirus.constants';

export const ANTIVIRUS_ENV_FILE = `${ANTIVIRUS_HOST_CONFIG_DIR}/env`;

export const ANTIVIRUS_LOAD_ENV = `[ -f ${ANTIVIRUS_ENV_FILE} ] && . ${ANTIVIRUS_ENV_FILE}`;

/** Exit code of a manual scan that found another scan running. */
export const ANTIVIRUS_BUSY_EXIT = 75;
