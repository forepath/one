/**
 * Shell building blocks shared by the built-in user data (integrated stacks, bare servers, generated script templates)
 * and the add-ons that prepare hosts over SSH. They run on the base images the built-in provisioning supports
 * (BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES): Ubuntu and Debian (apt) and the Enterprise Linux family Rocky Linux,
 * AlmaLinux and CentOS Stream (dnf). Every block expects bash, root, systemd and a `log` function; the package blocks
 * need {@link buildHostPackageManagerScript} earlier in the same script. Kept compact: user data has a size limit.
 */

/** Docker CE repository for the Enterprise Linux family (Rocky, Alma, CentOS Stream, RHEL). */
export const DOCKER_CE_EL_REPO_URL = 'https://download.docker.com/linux/centos/docker-ce.repo';

/** Docker CE repository for Fedora. */
export const DOCKER_CE_FEDORA_REPO_URL = 'https://download.docker.com/linux/fedora/docker-ce.repo';

/** Host-wide lock file that serializes package operations of Decabill add-ons (installs, upgrades, removals). */
export const HOST_PACKAGE_LOCK_PATH = '/run/decabill-pkg.lock';

/** Longest wait for the package lock (another add-on's install or an upgrade may hold it). */
export const HOST_PACKAGE_LOCK_WAIT_SECONDS = 1800;
