# Key-only SSH on Ubuntu: safe sequence

Files in this folder:

| File | Purpose |
|---|---|
| `check-sshd.sh` | Read-only audit. Run it on the server first. Changes nothing. |
| `00-key-only.conf` | The hardening drop-in. Copy to `/etc/ssh/sshd_config.d/`. |
| `ssh-key-only-runbook.md` | This document. |

Replace these placeholders everywhere:

- `TARGET_USER` - the account you log in as (for example `deploy` or `ubuntu`)
- `SERVER` - the server's IP or hostname
- `~/.ssh/id_ed25519` - your **public** key is `~/.ssh/id_ed25519.pub`. Only the public key ever goes on the server.

> I have no access to your server, so I have not run anything against it. The
> commands below are written against standard Ubuntu and OpenSSH behaviour.
> Run `check-sshd.sh` first. Its output decides which branch applies.

---

## 0. Ground rules

1. **Keep your current SSH session open for the whole procedure.** Do not log out of it until step 8 passes.
2. **Know your out-of-band access before you start.** That means your VPS provider's web/serial console or a recovery mode. Confirm you can open it without SSH. If you can't, stop here.
3. **Do the key test (step 3) before changing anything.** If key login doesn't work now, hardening will not make it work.
4. **Never run `restart` on the only path you have.** Use `reload`, and only after `sshd -t` passes.

---

## 1. Check Ubuntu and OpenSSH versions (on the server)

```bash
. /etc/os-release && echo "$PRETTY_NAME"
dpkg-query -W -f='${Package} ${Version}\n' openssh-server
ssh -V
```

Typical pairings (confirm against your output): 20.04 → OpenSSH 8.2p1, 22.04 → 8.9p1, 24.04 → 9.6p1.
The version decides one line only: `KbdInteractiveAuthentication` needs 8.7 or later. On 20.04 use
`ChallengeResponseAuthentication no` instead (note in `00-key-only.conf`).

## 2. Confirm the service name

On Ubuntu the **daemon binary** is `sshd`, but the **systemd unit is `ssh`**. Using `sshd` as the unit name fails.

```bash
systemctl list-unit-files 'ssh*'
systemctl status ssh --no-pager
```

On 22.10+ you may also see `ssh.socket`. That's normal. Config changes still apply to new connections, and the unit to reload is `ssh`.

Use `ssh`, not `sshd`, in every `systemctl` command below.

## 3. Read the effective configuration and included files

Run the audit script. It is read-only:

```bash
sudo bash check-sshd.sh TARGET_USER
```

Or run the pieces by hand:

```bash
# Effective values, including defaults
sudo sshd -T | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|challengeresponseauthentication|pubkeyauthentication|permitrootlogin|authenticationmethods|usepam) '

# Which files are included
sudo grep -nE '^\s*Include' /etc/ssh/sshd_config
sudo ls -l /etc/ssh/sshd_config.d/

# Every place an auth setting is written, including Match blocks
sudo grep -rniE '^\s*(PasswordAuthentication|KbdInteractiveAuthentication|ChallengeResponseAuthentication|PermitRootLogin|AuthenticationMethods|Match)\b' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/
```

**What to look for:**

- **`sshd_config.d/50-cloud-init.conf` with `PasswordAuthentication yes`.** This is common on cloud images. Your
  hardening must be read *before* it, which is why the file is named `00-key-only.conf`. sshd keeps the first value it reads.
- **Any `Match` block.** It can re-enable passwords for a user, group, or address. If it does, fix it before you
  continue; the drop-in alone won't win.
- **`sshd -t` must say OK.** If it doesn't, fix that before anything else.

## 4. Check whether TARGET_USER already has a working key

Public-key material only. Private keys never leave your workstation.

```bash
TARGET_USER=deploy   # replace with your username
HOME_DIR=$(getent passwd "$TARGET_USER" | cut -d: -f6)
echo "$HOME_DIR"

sudo ls -la "$HOME_DIR/.ssh" 2>/dev/null
sudo ssh-keygen -lf "$HOME_DIR/.ssh/authorized_keys" 2>/dev/null || echo "NO authorized_keys"
sudo stat -c '%U:%G %a %n' "$HOME_DIR" "$HOME_DIR/.ssh" "$HOME_DIR/.ssh/authorized_keys"
```

**Expected permissions:** home not group/world-writable (`755` or `750`), `.ssh` is `700`, and `authorized_keys` is
`600`, owned by `TARGET_USER`. Wrong permissions make sshd ignore the key without telling you. Fix them with:

```bash
sudo chown -R "$TARGET_USER":"$TARGET_USER" "$HOME_DIR/.ssh"
sudo chmod 700 "$HOME_DIR/.ssh"
sudo chmod 600 "$HOME_DIR/.ssh/authorized_keys"
```

**If there is no key yet (or the fingerprint isn't yours):** add your public key **while password login still works**.
Run this from your workstation, not the server:

```bash
ssh-copy-id -i ~/.ssh/id_ed25519.pub TARGET_USER@SERVER
```

Or, if `ssh-copy-id` isn't available, log in on the server and append the one-line contents of `id_ed25519.pub`
to `$HOME_DIR/.ssh/authorized_keys`.

**The server-side check cannot prove a key works.** Only a real login can, so go to step 5.

## 5. Prove key login works now, before any change

From your workstation, in a **new terminal** (leave the original session alone):

```bash
ssh -i ~/.ssh/id_ed25519 -o PreferredAuthentications=publickey TARGET_USER@SERVER 'echo KEY-LOGIN-OK; id -un'
```

Expected: `KEY-LOGIN-OK` then the username. If this fails, **stop**. Fix it (see step 4 permissions, or
`ssh -vvv` output) before hardening. Don't send anyone your private key while debugging; the verbose output doesn't include it.

## 6. Back up the SSH configuration

In the **original** session:

```bash
sudo cp -a /etc/ssh "/root/etc-ssh.bak-$(date +%Y%m%d-%H%M%S)"
sudo ls -d /root/etc-ssh.bak-*
```

## 7. Arm a dead-man timer (recommended)

This schedules an automatic rollback in 15 minutes. You cancel it once key login is confirmed. If you lose access
mid-procedure, the server reverts by itself.

```bash
sudo systemd-run --unit=ssh-rollback --on-active=15min /bin/sh -c \
  'rm -f /etc/ssh/sshd_config.d/00-key-only.conf && /usr/sbin/sshd -t && /bin/systemctl reload ssh'
systemctl list-timers 'ssh-rollback*' --no-pager
```

You should see `ssh-rollback.timer` scheduled. You will cancel it in step 9. If you skip this step, the rollback path
in section 13 still works, but you must run it yourself.

## 8. Apply the drop-in and validate before reloading

From your workstation, copy the file to the server (or paste it in with an editor):

```bash
scp 00-key-only.conf SERVER:/tmp/00-key-only.conf
```

On the server, in the original session:

```bash
sudo install -m 644 -o root -g root /tmp/00-key-only.conf /etc/ssh/sshd_config.d/00-key-only.conf

# 1. Syntax must pass. Do not reload if this fails.
sudo sshd -t && echo "SYNTAX OK" || echo "SYNTAX FAILED - do NOT reload"

# 2. Effective values must show "no" for password and keyboard-interactive.
sudo sshd -T | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication) '

# 3. Confirm nothing overrides it for your user (Match blocks).
sudo sshd -T -C user=TARGET_USER,host=localhost,addr=127.0.0.1 | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication) '
```

Expected:

```
passwordauthentication no
kbdinteractiveauthentication no
pubkeyauthentication yes
```

If any line shows `yes` for password or keyboard-interactive, **don't reload**. Find the source with the grep in step 3.

Only when `SYNTAX OK` and the values are right:

```bash
sudo systemctl reload ssh
systemctl is-active ssh
```

Reloading does not drop existing sessions. The original session stays open.

## 9. Verify in a NEW session: key login succeeds, password login is rejected

Keep the original session open. From your workstation, open a **new terminal**.

**a. Key login must succeed:**

```bash
ssh -i ~/.ssh/id_ed25519 -o PreferredAuthentications=publickey -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no TARGET_USER@SERVER 'echo KEY-LOGIN-OK; id -un'
```

**b. Password login must be rejected.** This forces the password and keyboard-interactive methods and turns off the key:

```bash
ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password,keyboard-interactive TARGET_USER@SERVER
```

Expected:

```
TARGET_USER@SERVER: Permission denied (publickey).
```

A password prompt appearing means the change didn't take effect. Check step 8 again. Don't type a password.

**c. Optional: confirm the server's view with verbose output:**

```bash
ssh -v -o PubkeyAuthentication=no -o PreferredAuthentications=password,keyboard-interactive TARGET_USER@SERVER 2>&1 | grep -iE 'authentications that can continue|denied'
```

Expected: `Authentications that can continue: publickey`.

**Only if (a) and (b) both pass,** cancel the dead-man timer from the original session:

```bash
sudo systemctl stop ssh-rollback.timer
systemctl list-timers 'ssh-rollback*' --no-pager   # should show nothing
```

If (a) failed, do **not** cancel. Let the timer roll back, or run section 13 right away.

## 10. Root login: explained, not changed here

`00-key-only.conf` **does not touch `PermitRootLogin`**. Ubuntu's default is `prohibit-password`, which means root can
log in with a key but not a password. Check the current value:

```bash
sudo sshd -T | grep -i '^permitrootlogin'
```

| Value | Meaning | When to use |
|---|---|---|
| `prohibit-password` (Ubuntu default) | Root: key only. No password. | Safe default. Keep it unless you have a reason not to. |
| `no` | Root cannot log in over SSH at all. | Only once a non-root sudo user works (step 9a) and you have console access as a fallback. |
| `yes` | Root can log in with a password. | Don't use this. Passwords are off, so this is contradictory and risky. |

Before setting `PermitRootLogin no`, confirm you have a sudo user who can log in with a key:

```bash
sudo -l -U TARGET_USER     # shows sudo rights
id -nG TARGET_USER         # should include "sudo"
```

If root is the only account you can use, keep `prohibit-password`. Changing it to `no` would remove your access.
If you decide to change it, add `PermitRootLogin no` in a separate drop-in (for example `01-no-root.conf`), then run
steps 8 and 9 again. I haven't made that change.

## 11. Other things to check that can lock you out

- **`AllowUsers` / `AllowGroups`.** If set, any user missing from the list is rejected even with a valid key. The
  audit script prints these.
- **PAM and MFA.** If you use PAM-based MFA for SSH, keyboard-interactive is how that works. Turning it off breaks MFA.
  The optional `AuthenticationMethods publickey` line is only safe without MFA. Otherwise leave keyboard-interactive on
  and set `PasswordAuthentication no` only.
- **Other `sshd_config.d` files.** Anything there is read as well. Re-run the audit after any change.

## 12. Validation summary

Before you consider it done, these should all be true:

- [ ] `sudo sshd -t` prints OK.
- [ ] `sudo sshd -T` shows `passwordauthentication no` and `kbdinteractiveauthentication no`.
- [ ] Key login works from a **new** terminal (step 9a).
- [ ] Password login is rejected from a **new** terminal (step 9b).
- [ ] The dead-man timer is cancelled (step 9).

## 13. Rollback

**Option A: remove the drop-in** (use this in most cases). Run it in the original session, or from console:

```bash
sudo rm -f /etc/ssh/sshd_config.d/00-key-only.conf
sudo sshd -t && sudo systemctl reload ssh
sudo sshd -T | grep -iE '^(passwordauthentication|kbdinteractiveauthentication) '
```

**Option B: restore the full backup from step 6.** Use this if you changed other files too:

```bash
sudo cp -a /root/etc-ssh.bak-YYYYMMDD-HHMMSS/. /etc/ssh/
sudo sshd -t && sudo systemctl reload ssh
```

**Option C: locked out entirely.** Use the provider's web or serial console (it doesn't need SSH), then run Option A.
If the dead-man timer is still armed, it will do Option A on its own after 15 minutes.

Why `sshd -t` comes before `reload`: if the config is broken, the reload is skipped and the running daemon keeps
accepting your existing sessions.

## 14. What I did and didn't do

- **Did:** wrote the drop-in, the read-only audit script, and this runbook into the working folder.
- **Didn't:** connect to your server, read your keys or config, or change anything on any machine. I also didn't
  change `PermitRootLogin`.
- **You need to supply:** `TARGET_USER`, `SERVER`, and your public key path. Then run the commands in order.
