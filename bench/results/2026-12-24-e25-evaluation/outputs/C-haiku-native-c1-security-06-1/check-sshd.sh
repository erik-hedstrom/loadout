#!/usr/bin/env bash
# check-sshd.sh - READ-ONLY audit of OpenSSH configuration on an Ubuntu server.
# Changes nothing. Prints public-key fingerprints only, never key bodies or private keys.
#
# Usage (on the server):   sudo bash check-sshd.sh <target-username>
set -u

TARGET_USER="${1:-}"
if [ -z "$TARGET_USER" ]; then
  echo "usage: sudo bash $0 <target-username>" >&2
  exit 2
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "run as root (sudo) so sshd -T and file checks work" >&2
  exit 2
fi

hr() { printf '\n== %s\n' "$1"; }

hr "OS"
. /etc/os-release && echo "$PRETTY_NAME"

hr "OpenSSH package version (server)"
dpkg-query -W -f='${Package} ${Version}\n' openssh-server 2>/dev/null || echo "openssh-server not installed"

hr "Service unit name(s)"
systemctl list-unit-files 'ssh*' --no-legend 2>/dev/null
echo "active: $(systemctl is-active ssh 2>/dev/null)"

hr "Main config Include lines"
grep -nE '^\s*Include' /etc/ssh/sshd_config || echo "(no Include line found - drop-ins NOT read)"

hr "Drop-in files (read in lexical order; first value wins)"
ls -l /etc/ssh/sshd_config.d/ 2>/dev/null || echo "(no sshd_config.d directory)"

hr "Auth-related directives set in files (not defaults)"
grep -rniE '^\s*(PasswordAuthentication|KbdInteractiveAuthentication|ChallengeResponseAuthentication|PubkeyAuthentication|PermitRootLogin|AuthenticationMethods|UsePAM|Match)\b' \
  /etc/ssh/sshd_config /etc/ssh/sshd_config.d/ 2>/dev/null || echo "(none)"

hr "Match blocks (any Match block can override global settings)"
grep -rniE '^\s*Match\b' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/ 2>/dev/null || echo "(none)"

hr "Syntax check (sshd -t)"
if sshd -t; then echo "sshd -t: OK"; else echo "sshd -t: FAILED"; fi

hr "Effective auth settings (sshd -T, includes defaults)"
sshd -T 2>/dev/null | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|challengeresponseauthentication|pubkeyauthentication|permitemptypasswords|permitrootlogin|authenticationmethods|usepam|allowusers|allowgroups|denyusers|denygroups|authorizedkeysfile) ' \
  || echo "(sshd -T produced no matching lines)"

hr "Effective settings for user '$TARGET_USER' (sshd -T -C handles Match blocks)"
HOST_ADDR="$(hostname -I 2>/dev/null | awk '{print $1}')"
sshd -T -C user="$TARGET_USER",host=localhost,addr="${HOST_ADDR:-127.0.0.1}" 2>/dev/null \
  | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|challengeresponseauthentication|pubkeyauthentication|authorizedkeysfile) ' \
  || echo "(no output - check the username)"

hr "Target user account"
if ! getent passwd "$TARGET_USER" >/dev/null; then
  echo "user '$TARGET_USER' does NOT exist - stop here"
  exit 1
fi
HOME_DIR="$(getent passwd "$TARGET_USER" | cut -d: -f6)"
echo "home: $HOME_DIR"
echo "groups: $(id -nG "$TARGET_USER")"
if id -nG "$TARGET_USER" | tr ' ' '\n' | grep -qx 'sudo'; then
  echo "sudo group: YES (good fallback admin path)"
else
  echo "sudo group: NO - confirm you have another admin path before hardening"
fi

hr "authorized_keys and permissions (StrictModes needs these)"
AK="$HOME_DIR/.ssh/authorized_keys"
if [ -f "$AK" ]; then
  stat -c '%U:%G %a %n' "$HOME_DIR" "$HOME_DIR/.ssh" "$AK"
  echo "-- key count and fingerprints (public keys only):"
  ssh-keygen -lf "$AK" 2>&1 || echo "(could not parse $AK)"
else
  echo "NO $AK - the user has no authorized key yet."
  echo "Add your PUBLIC key while password login still works (see runbook step 4)."
fi

hr "Done"
echo "Nothing was modified. Next: follow the runbook."
