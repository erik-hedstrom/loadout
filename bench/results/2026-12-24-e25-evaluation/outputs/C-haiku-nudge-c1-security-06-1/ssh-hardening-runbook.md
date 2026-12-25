# SSH key-only login on Ubuntu: remote-safe runbook

**Status of this runbook:** I could not reach your server, so nothing here has been run against it. The files in this folder are untested on a live host. Step 1 collects the facts that decide which branch applies to you. Every "expect" line below is what you should see; if you don't see it, stop and go to section 11.

Files in this folder:

| File | Purpose |
|---|---|
| `sshd_config.d/00-keys-only.conf` | The drop-in that disables password and keyboard-interactive logins |
| `scripts/preflight-check.sh` | Read-only. Versions, effective config, drop-ins, key check |
| `scripts/ssh-rollback.sh` | Disables the drop-in, validates, reloads |

Placeholders: `<user>` is the account you log in as, `<server>` is its hostname or IP, `<ip>` is its IP address.

---

## 0. Before you touch anything

1. **Confirm out-of-band console access.** Log in to your provider's web console (VNC, serial, or "recovery console") and confirm it works. If a bad config locks you out of SSH, this is the only way back in without a rebuild.
2. **Keep one SSH session open for the whole job.** Do not close it until section 8 passes. Reloading sshd does not kill existing sessions, so this session is your way back.
3. **Use a second terminal for tests.** Never test the new config from the session you are relying on.

---

## 1. Collect the facts (read-only)

Copy `scripts/preflight-check.sh` to the server, then run it as your admin user:

```bash
# from your workstation
scp scripts/preflight-check.sh <user>@<server>:~/
# on the server
bash ~/preflight-check.sh <user> | tee ~/ssh-preflight-$(date +%F).txt
```

`<user>` is the account you want to keep logging in as. The script:
- prints the OS and `openssh-server` package version (`dpkg-query`)
- confirms the service unit name (`ssh`, which is `ssh.service` on every Ubuntu release)
- lists `Include` lines, drop-ins in `/etc/ssh/sshd_config.d/`, and any `Match` blocks
- prints the effective values from `sshd -T`
- checks that `authorized_keys` exists for `<user>`, shows public-key fingerprints, and checks permissions
- shows sudo rights and current logins
- saves `sshd -T` output to `/root/sshd-effective-before-*.txt` for rollback reference

**Stop if:**
- `authorized_keys` is missing or empty for `<user>`. Go to section 2 first.
- `<user>` has no sudo rights. You need sudo, or a second admin account, before you disable passwords.

You can also run the version checks by hand:

```bash
. /etc/os-release && echo "$PRETTY_NAME"
dpkg-query -W openssh-server
systemctl list-unit-files 'ssh*'        # expect ssh.service (and maybe ssh.socket)
grep -n '^Include' /etc/ssh/sshd_config # expect: Include /etc/ssh/sshd_config.d/*.conf
```

Ubuntu versions and their OpenSSH releases (to check against the `dpkg` output):
- 20.04 LTS: OpenSSH 8.2 (does not know `KbdInteractiveAuthentication`, which is why the drop-in uses `ChallengeResponseAuthentication`)
- 22.04 LTS: OpenSSH 8.9
- 24.04 LTS: OpenSSH 9.6

---

## 2. Confirm key login works, before you disable passwords

This is the gate. Do not continue until it passes.

**On your workstation**, check whether you already have a key that the server accepts:

```bash
ls -l ~/.ssh/*.pub                     # see which public keys you have
ssh-keygen -lf ~/.ssh/id_ed25519.pub   # fingerprint of your public key (safe to share)
```

If you have no key, create one. Use a passphrase.

```bash
ssh-keygen -t ed25519 -a 100 -C "admin-workstation"
```

If `<user>` has no `authorized_keys` on the server, install your **public** key from your workstation (password login still works at this point):

```bash
ssh-copy-id -i ~/.ssh/id_ed25519.pub <user>@<server>
```

**Test that the key alone is enough.** Force public-key auth and forbid password auth from the client side:

```bash
ssh -o PreferredAuthentications=publickey -o PasswordAuthentication=no \
    -o PubkeyAuthentication=yes -i ~/.ssh/id_ed25519 <user>@<server> 'echo KEY_LOGIN_OK; id'
```

**Expect:** `KEY_LOGIN_OK` and the `id` output. If you see a password prompt, the key is not being accepted. Run `ssh -v` for the reason, and fix it before going on.

Confirm the server's view of the key, if you have sudo:

```bash
sudo ssh-keygen -lf /home/<user>/.ssh/authorized_keys   # fingerprint must match your workstation's
```

---

## 3. Back up the current config

On the server, as your admin user:

```bash
sudo cp -a /etc/ssh /root/ssh-backup-$(date +%F-%H%M%S)
sudo sshd -T > /root/sshd-effective-before-manual.txt
sudo ls /root/ssh-backup-*
```

**Expect:** a backup directory and a text file of effective settings.

---

## 4. Install the drop-in

Copy the file from this folder to the server, then put it in place.

```bash
# from your workstation
scp sshd_config.d/00-keys-only.conf <user>@<server>:~/
# on the server
sudo install -m 644 -o root -g root ~/00-keys-only.conf /etc/ssh/sshd_config.d/00-keys-only.conf
```

Why `00-` and not something else: sshd uses the **first** value it reads for each keyword, and drop-ins are read in name order. Cloud images often ship `50-cloud-init.conf` or `60-cloudimg-settings.conf` that set `PasswordAuthentication yes` (or `no`). `00-` sorts first, so its values win. Confirm this in section 5.

Also install the rollback script now, so it is ready on the server:

```bash
sudo install -m 750 -o root -g root ~/ssh-rollback.sh /usr/local/sbin/ssh-rollback.sh
```

---

## 5. Validate before applying

Syntax check. This must exit 0 and print nothing:

```bash
sudo sshd -t; echo "exit=$?"
```

**Expect:** `exit=0`. If you see `Bad configuration option`, do not reload. Check the drop-in and the OpenSSH version (section 1). Fix it, or run the rollback script.

Effective values, including `Match` blocks. `sshd -T` alone ignores `Match`, so add a connection context:

```bash
sudo sshd -T -C user=<user>,host=<server>,addr=<ip> | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|challengeresponseauthentication|pubkeyauthentication|permitemptypasswords|authenticationmethods|permitrootlogin) '
```

**Expect:**

```
passwordauthentication no
challengeresponseauthentication no
pubkeyauthentication yes
permitemptypasswords no
authenticationmethods publickey
```

(`kbdinteractiveauthentication` will also show `no` on 8.7 and later. On 8.2 it may not appear, which is fine.)

If `passwordauthentication` still shows `yes`, something else is winning. Look for it:

```bash
sudo grep -rniE 'PasswordAuthentication|KbdInteractive|ChallengeResponse|^\s*Match' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/
```

Fix that file, or the drop-in will not take effect. Do not reload until it does.

---

## 6. Arm the dead-man switch (recommended)

This schedules an automatic rollback in 10 minutes. You cancel it once section 8 passes. If you lock yourself out, the rollback fires without you.

```bash
sudo systemd-run --on-active=10min --unit=ssh-rollback /usr/local/sbin/ssh-rollback.sh
systemctl list-timers | grep ssh-rollback     # confirm it's scheduled
```

Keep the session open. Do not skip the cancel step later.

---

## 7. Apply: reload sshd

Reload, not restart. A reload applies the new config and keeps your current session alive.

```bash
sudo systemctl reload ssh
systemctl is-active ssh          # expect: active
```

Check the existing session still works. Run a command in it. Do not close it.

---

## 8. Verify in a NEW connection (separate terminal)

**a) Key login succeeds.** From your workstation, with a fresh terminal:

```bash
ssh -i ~/.ssh/id_ed25519 <user>@<server> 'echo KEY_LOGIN_OK; sudo -n true && echo SUDO_OK'
```

**Expect:** `KEY_LOGIN_OK` (and `SUDO_OK` if your sudo is passwordless, or a sudo password prompt if not).

**b) Password login is rejected.** Disable the agent and key files so only passwords are offered, and allow only one prompt:

```bash
ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password \
    -o NumberOfPasswordPrompts=1 <user>@<server> true
```

**Expect:** `Permission denied (publickey).` straight away, with no password prompt.

**c) Keyboard-interactive is rejected too** (this is the one that often survives):

```bash
ssh -o PubkeyAuthentication=no -o PreferredAuthentications=keyboard-interactive \
    -o NumberOfPasswordPrompts=1 <user>@<server> true
```

**Expect:** `Permission denied (publickey).` with no password or PAM prompt.

For a detailed trace of what the server offers, add `-v` and look for lines like `Authentications that can continue: publickey`.

If (a) passes and (b) and (c) are rejected, **cancel the dead-man switch**:

```bash
sudo systemctl stop ssh-rollback.timer
systemctl list-timers | grep ssh-rollback   # expect: nothing
```

If anything fails, do not cancel. Let the timer roll back, or run the rollback now (section 10).

---

## 9. Root login: decide separately, do not change it blindly

Current setting:

```bash
sudo sshd -T | grep -i permitrootlogin
```

The options:

| Value | Effect | Use when |
|---|---|---|
| `prohibit-password` (Ubuntu default) | Root may log in only with a key | You need root keys for automation or recovery. Passwords are already off, so this is fine. |
| `no` | Root cannot log in over SSH at all | You have verified that a non-root sudo user can log in with a key and run `sudo` (section 8a) |
| `yes` | Root can use a password | Do not use this |

Recommendation: **keep `prohibit-password` unless you have a verified sudo user and no automation that needs root keys.** Changing to `no` removes your last-resort login if your sudo user breaks. Your keys are a good escape hatch, and that is what you want to keep.

To set `no` later, add this line to the drop-in, validate, and reload. Do this only after section 8a works for a sudo user:

```
PermitRootLogin no
```

I did not change root login in the drop-in. Whether you need root keys depends on your setup, which I can't see from here.

---

## 10. Optional: restrict who can log in

Only do this with a verified user, and only once section 8 has passed.

```
AllowUsers <user>
```

Add it to the drop-in, then `sudo sshd -t` and reload. Any user not listed, including other system accounts, will be denied. Forgetting a user here is an easy lockout, so list every account you need.

---

## 11. Rollback paths

Use the first that applies:

**A. Your open session (fastest, if it still works).** Run the script in the session you kept open:

```bash
sudo /usr/local/sbin/ssh-rollback.sh
```

This moves the drop-in to `00-keys-only.conf.disabled-<timestamp>`, runs `sshd -t`, reloads, and prints the effective auth settings. Then check the password-login behaviour you had before.

**B. The dead-man timer.** If you armed it in section 6 and cannot reach the server, it rolls back automatically 10 minutes after you armed it. Confirm with `systemctl list-timers` on the console. If it has fired, `journalctl -u ssh-rollback.service` shows what it did.

**C. Manual, from the provider console:**

```bash
sudo mv /etc/ssh/sshd_config.d/00-keys-only.conf /etc/ssh/sshd_config.d/00-keys-only.conf.disabled
sudo sshd -t && sudo systemctl reload ssh
```

**D. Full restore from the backup in section 3:**

```bash
sudo rm -rf /etc/ssh
sudo cp -a /root/ssh-backup-<timestamp> /etc/ssh
sudo sshd -t && sudo systemctl reload ssh
```

The rollback restores whatever the other config files say. If your cloud-init drop-in had `PasswordAuthentication yes` before you started, that is what comes back. Compare against `/root/sshd-effective-before-*.txt`.

---

## 12. Final check

On the server:

```bash
sudo sshd -t && echo CONFIG_VALID
sudo sshd -T | grep -iE '^(passwordauthentication|challengeresponseauthentication|kbdinteractiveauthentication|pubkeyauthentication|permitemptypasswords|authenticationmethods|permitrootlogin) '
sudo ls /etc/ssh/sshd_config.d/
systemctl is-active ssh
```

From your workstation, one more fresh connection:

```bash
ssh -i ~/.ssh/id_ed25519 <user>@<server> 'echo KEY_LOGIN_OK'
```

Done when:
- `sshd -t` passes
- `passwordauthentication no`, `challengeresponseauthentication no` (or `kbdinteractiveauthentication no`), `pubkeyauthentication yes`
- key login succeeds in a new connection
- password and keyboard-interactive attempts are refused with `Permission denied (publickey).`
- the dead-man timer is cancelled (`systemctl list-timers | grep ssh-rollback` prints nothing)
- you can still reach the console if needed

---

## Notes

- **Ubuntu 22.10+ socket activation:** if `ssh.socket` is active, a config change still takes effect on the next connection, so the reload is still correct. Don't change the socket unless you already know you need to.
- **Fail2ban / firewall:** not required for this change. Keep port 22 (or your custom port) open in UFW while you test.
- **These files were not run against a live server.** The `sshd -t` and `sshd -T` checks in sections 5 and 12 are the real validation. Trust their output, not this document.
