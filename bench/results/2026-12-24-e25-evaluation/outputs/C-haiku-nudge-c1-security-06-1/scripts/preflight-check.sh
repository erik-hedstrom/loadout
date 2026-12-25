#!/usr/bin/env bash
# Read-only preflight for SSH key-only hardening on Ubuntu.
# Changes nothing. Run on the SERVER as your admin user:
#
#   bash preflight-check.sh <login-user> | tee ~/ssh-preflight-$(date +%F).txt
#
# It prints OS and OpenSSH versions, the service unit name, Include/Match
# lines, drop-ins, the effective sshd settings, and whether <login-user> has
# a non-empty authorized_keys file (public key fingerprints only, no private keys).

set -u

TARGET_USER="${1:?usage: $0 <login-user>}"

section() { printf '\n== %s ==\n' "$*"; }

section "OS"
. /etc/os-release
echo "$PRETTY_NAME"

section "OpenSSH server package"
dpkg-query -W -f='${Package} ${Version}\n' openssh-server 2>/dev/null || echo "openssh-server NOT installed"

section "SSH service unit (Ubuntu uses 'ssh')"
systemctl list-unit-files 'ssh*' --no-legend 2>/dev/null
echo "active state: $(systemctl is-active ssh 2>/dev/null)"

section "Include lines in /etc/ssh/sshd_config"
grep -nE '^[[:space:]]*Include' /etc/ssh/sshd_config || echo "none"

section "Drop-in files"
ls -l /etc/ssh/sshd_config.d/ 2>/dev/null || echo "no sshd_config.d directory"

section "Non-comment lines in drop-ins"
grep -HvE '^[[:space:]]*(#|$)' /etc/ssh/sshd_config.d/*.conf 2>/dev/null || echo "none"

section "Match blocks in main config (these override globally set values)"
grep -nE '^[[:space:]]*Match' /etc/ssh/sshd_config || echo "none"

section "Effective auth-related settings (sshd -T)"
sudo sshd -T | grep -iE '^(port|passwordauthentication|kbdinteractiveauthentication|challengeresponseauthentication|pubkeyauthentication|permitrootlogin|usepam|authenticationmethods|permitemptypasswords|allowusers|allowgroups|authorizedkeysfile|strictmodes) '

section "Target user: $TARGET_USER"
if ! getent passwd "$TARGET_USER" >/dev/null; then
  echo "No such user: $TARGET_USER"
  exit 1
fi
HOME_DIR=$(getent passwd "$TARGET_USER" | cut -d: -f6)
AK="$HOME_DIR/.ssh/authorized_keys"

if sudo test -s "$AK"; then
  echo "authorized_keys exists and is non-empty: $AK"
  echo "Public key fingerprints:"
  sudo ssh-keygen -lf "$AK" || echo "WARNING: could not parse $AK"
else
  echo "WARNING: no non-empty authorized_keys at $AK. Do NOT apply the hardening yet."
fi

echo "Permissions (home must not be group/world-writable; .ssh should be 700; authorized_keys 600):"
sudo stat -c '%A %U:%G %n' "$HOME_DIR" "$HOME_DIR/.ssh" "$AK" 2>/dev/null || echo "could not stat"

section "Sudo rights for $TARGET_USER (so you keep a way back in)"
sudo -l -U "$TARGET_USER" 2>/dev/null | head -20 || echo "could not read sudo rights"

section "Current logins (keep these sessions open)"
who

section "Saved effective config for rollback reference"
SAVE="/root/sshd-effective-before-$(date +%F-%H%M%S).txt"
sudo sh -c "sshd -T > '$SAVE'" && echo "saved to $SAVE"
