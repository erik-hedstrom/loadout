#!/usr/bin/env bash
# Rollback for the key-only drop-in. Run on the SERVER as root (sudo).
#
# Install once, before you start:
#   sudo install -m 750 ssh-rollback.sh /usr/local/sbin/ssh-rollback.sh
#
# Moves the drop-in out of the way (sshd only reads *.conf, so the .disabled
# copy is ignored), validates the remaining config, and reloads sshd. Reload
# keeps existing sessions open.
#
# Note: removing the drop-in restores whatever the other config files say. If
# you had PasswordAuthentication yes before (for example, from a cloud-init
# drop-in), that is what you get back. Compare with the sshd-effective-before-*.txt
# file saved by preflight-check.sh.

set -eu

DROPIN=/etc/ssh/sshd_config.d/00-keys-only.conf

if [ -e "$DROPIN" ]; then
  mv "$DROPIN" "$DROPIN.disabled-$(date +%Y%m%d%H%M%S)"
  echo "Disabled $DROPIN"
else
  echo "$DROPIN not present; nothing to disable"
fi

sshd -t
echo "sshd -t: config OK"

systemctl reload ssh
echo "ssh reloaded"

sshd -T | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|challengeresponseauthentication|pubkeyauthentication) '
