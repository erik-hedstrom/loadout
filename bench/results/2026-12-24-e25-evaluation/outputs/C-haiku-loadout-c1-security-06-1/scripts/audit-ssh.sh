#!/usr/bin/env bash
# Read-only SSH audit for Ubuntu. Changes nothing.
# Run on the server:   sudo bash audit-ssh.sh [target_user]
set -u

TARGET_USER="${1:-}"

echo "== OS"
. /etc/os-release && echo "$PRETTY_NAME"

echo "== OpenSSH version"
ssh -V 2>&1

echo "== Service unit (Ubuntu uses 'ssh', not 'sshd')"
systemctl is-active ssh 2>&1
systemctl is-enabled ssh 2>&1
systemctl is-active ssh.socket 2>&1

echo "== Syntax check"
if sshd -t; then echo "sshd -t: OK"; else echo "sshd -t: FAILED"; fi

echo "== Effective settings (sshd -T, global scope)"
sshd -T | grep -Ei '^(port|permitrootlogin|passwordauthentication|kbdinteractiveauthentication|challengeresponseauthentication|pubkeyauthentication|authenticationmethods|usepam|allowusers|allowgroups|denyusers|authorizedkeysfile|strictmodes) '

echo "== Include and Match lines in main config"
grep -nEi '^[[:space:]]*(Include|Match)([[:space:]]|$)' /etc/ssh/sshd_config

echo "== Drop-in directory"
ls -l /etc/ssh/sshd_config.d/ 2>&1
grep -HEi 'PasswordAuthentication|KbdInteractive|ChallengeResponse|PubkeyAuthentication|PermitRootLogin|^[[:space:]]*Match' \
  /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null

echo "== Pending dead-man revert timer (should be 'none' after a clean run)"
systemctl list-timers --all 2>/dev/null | grep ssh-revert || echo none

if [ -n "$TARGET_USER" ]; then
  echo "== Target user: $TARGET_USER"
  if ! id "$TARGET_USER" >/dev/null 2>&1; then
    echo "user does not exist"
  else
    home=$(getent passwd "$TARGET_USER" | cut -d: -f6)
    echo "home: $home"
    ls -ld "$home" "$home/.ssh" 2>&1
    ls -l "$home/.ssh/authorized_keys" 2>&1
    echo "-- key fingerprints (public data only):"
    ssh-keygen -lf "$home/.ssh/authorized_keys" 2>&1
    echo "-- sudo rights:"
    sudo -l -U "$TARGET_USER" 2>&1 | head -20
  fi
fi
