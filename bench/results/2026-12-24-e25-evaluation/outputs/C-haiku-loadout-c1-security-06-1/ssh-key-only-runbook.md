## Runbook: Ubuntu SSH key-only login
**Owner:** Server admin | **Frequency:** As needed (one-time hardening; re-run audit after OS upgrades)
**Last Updated:** 2026-12-24 | **Last Run:** not yet run against a live server (dry run only)

### Purpose
Turn off password and keyboard-interactive (PAM password prompt) logins over SSH so only public-key logins are accepted, without locking yourself out of a remote server.

### Prerequisites
- [ ] sudo access on the server for your admin user
- [ ] A working key pair on your Windows 11 workstation (`%USERPROFILE%\.ssh\id_ed25519` and `.pub`). Only the `.pub` file is copied to the server. Never share or paste the private key.
- [ ] One session already open to the server that you will **not close** until the end
- [ ] Out-of-band console access (your VPS/cloud provider's serial or web console) if you have it. This is the best rollback if all SSH access fails.
- [ ] `audit-ssh.sh` copied to the server (it only reads; it changes nothing)

### Key facts for Ubuntu
- The service is **`ssh`**, not `sshd`. `systemctl reload sshd` fails with "Unit sshd.service not found". The `sshd` name refers to the binary only.
- Ubuntu's `sshd_config` includes `/etc/ssh/sshd_config.d/*.conf`. For each keyword, **sshd uses the first value it reads**, so the drop-in name matters. `10-key-only.conf` sorts before cloud-init's `50-cloud-init.conf`, which often has `PasswordAuthentication yes`.
- `PasswordAuthentication no` alone is not enough. With `KbdInteractiveAuthentication yes` (or PAM), users can still type a password at a keyboard-interactive prompt. Disable both.
- Use `reload`, not `restart`. Reload applies new settings to new connections and keeps existing sessions alive.
- `sudo sshd -T` prints the effective settings. Check that output, not the files.

### Procedure

#### Step 1: Record OS and OpenSSH versions
Run on the server:
```bash
. /etc/os-release && echo "$PRETTY_NAME"
ssh -V
```
**Expected result:** an Ubuntu release line and `OpenSSH_x.y...`. The `Include` directive needs OpenSSH 8.2 or newer, which every supported Ubuntu release has.
**If it fails:** if `ssh -V` prints nothing or the server is not Ubuntu, stop. This runbook assumes Ubuntu.

#### Step 2: Audit current state (read-only)
Run on the server:
```bash
sudo bash audit-ssh.sh youruser
```
Replace `youruser` with the account you will log in as. The script prints: effective key settings, every `Include` and `Match` line, drop-in files, the target user's `.ssh` permissions and key fingerprints, and sudo rights.

**Expected result:** `sshd -t: OK`, `ssh.service` active, `authorized_keys` present with mode `600`, `.ssh` mode `700`, and `sudo -l` lists the commands the user may run.
**If it fails:**
- `sshd -t: FAILED`: fix the existing syntax error first. Do not add to a broken config.
- Any `Match` block: note it. A `Match` block in the main file can re-enable passwords for a user, group or address. Step 8 tests the effective result for your user.
- `authorized_keys` missing or the fingerprint is not your workstation key: go to Step 3.

#### Step 3: Confirm your intended user has a working key (gate)
On the server, the file must contain your workstation's **public** key. Check the fingerprint against your workstation:

On the workstation (PowerShell or Git Bash):
```powershell
ssh-keygen -lf $env:USERPROFILE\.ssh\id_ed25519.pub
```
On the server:
```bash
ssh-keygen -lf ~/.ssh/authorized_keys
```
If the fingerprint is missing, add the public key **while password login still works**. From the workstation in PowerShell:
```powershell
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh youruser@server.example.com "umask 077; mkdir -p ~/.ssh; cat >> ~/.ssh/authorized_keys"
```
(Git Bash or Linux: `ssh-copy-id -i ~/.ssh/id_ed25519.pub youruser@server.example.com`.)

Fix permissions if the audit showed anything else:
```bash
chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys
```

**Expected result:** fingerprints match.
**If it fails:** do not continue. Without a confirmed key, Step 9 locks you out.

#### Step 4: Prove key login from a NEW session (gate)
From the workstation, in a **new** terminal:
```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519 -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o ConnectTimeout=10 youruser@server.example.com "echo key-login-ok; whoami"
```
**Expected result:** `key-login-ok` and `youruser`, with no password prompt.
**If it fails:** do not continue. Check that the public key is in the file, that the account is not locked (`sudo passwd -S youruser`), and that the target user matches. Use `ssh -v` for the reason. Keep the original session open.

#### Step 5: Decide root login (do not change yet)
See the **Root login** section below. Nothing is changed in this step.

#### Step 6: Write the drop-in config
In the still-open original session:
```bash
sudo tee /etc/ssh/sshd_config.d/10-key-only.conf >/dev/null <<'EOF'
# Key-based login only. Managed by ssh-key-only-runbook.md.
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
EOF
sudo chmod 644 /etc/ssh/sshd_config.d/10-key-only.conf
```
This file is the same as `config/10-key-only.conf`. Do not edit `/etc/ssh/sshd_config` or the cloud-init file, so the change is easy to undo.

#### Step 7: Arm a dead-man revert (recommended)
This restores the old config in 30 minutes unless you cancel it. It protects you if you cannot reach the server later.
```bash
sudo systemd-run --unit=ssh-revert --on-active=30min /bin/sh -c 'rm -f /etc/ssh/sshd_config.d/10-key-only.conf && systemctl reload ssh'
systemctl list-timers --all | grep ssh-revert
```
**Expected result:** a timer listed for 30 minutes from now.
**Warning:** you must cancel it in Step 10, or it will undo the change. The timer is named `ssh-revert.timer`.

#### Step 8: Validate before applying (gate)
```bash
sudo sshd -t && echo "syntax OK"
sudo sshd -T | grep -Ei '^(passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|permitrootlogin) '
```
**Expected result:** `syntax OK` (no error output) and:
```
passwordauthentication no
kbdinteractiveauthentication no
pubkeyauthentication yes
permitrootlogin <unchanged>
```
Also test the context of your user, which catches `Match` overrides:
```bash
sudo sshd -T -C user=youruser,host=localhost,addr=127.0.0.1 | grep -Ei '^(passwordauthentication|kbdinteractiveauthentication) '
```
**If `sshd -t` fails:** do not reload. Remove the drop-in (`sudo rm -f /etc/ssh/sshd_config.d/10-key-only.conf`) and fix it.
**If `passwordauthentication` still says `yes`:** a `Match` block or a file that sorts before `10-` is overriding it. Look at the output of the audit script and fix it before reloading.

#### Step 9: Apply with reload
```bash
sudo systemctl reload ssh
systemctl status ssh --no-pager
```
**Expected result:** `active (running)` with no errors in the status output.
**If it fails:** `journalctl -u ssh -n 50 --no-pager`. Then run the rollback below from the still-open session.

#### Step 10: Verify from new sessions, then cancel the revert
Keep the original session open. From the workstation, in a **new** terminal:

**a) Key login still works:**
```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519 -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o ConnectTimeout=10 youruser@server.example.com "echo key-login-ok"
```
Expected: `key-login-ok`.

**b) Password login is rejected:**
```powershell
ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password,keyboard-interactive -o ConnectTimeout=10 youruser@server.example.com
```
Expected: no password prompt, and the final line is `youruser@server.example.com: Permission denied (publickey).`

**c) Cancel the dead-man timer (only after a and b pass):**
```bash
sudo systemctl stop ssh-revert.timer
systemctl list-timers --all | grep ssh-revert || echo "revert cancelled"
```
Expected: `revert cancelled`.

**d) Run the audit again** and check that `passwordauthentication no` and `kbdinteractiveauthentication no` appear in the effective settings.

Only close the original session after (a) through (d) pass.

### Root login (separate decision, not changed by this runbook)
Check the current value:
```bash
sudo sshd -T | grep -i '^permitrootlogin '
```
| Value | Meaning | When to use |
|-------|---------|-------------|
| `prohibit-password` | root may log in with a key only. Ubuntu default. | Keep this if you run automation as root by key. |
| `no` | root cannot log in over SSH at all. | Recommended once `youruser` can `sudo` and Step 4 works. Do this as a separate change with its own test. |
| `yes` | root can use a password. | Avoid. This is the riskiest setting. |

Before choosing `no`, check: that `sudo -l -U youruser` shows the rights you need; that no backup, cron, or deployment job logs in as root (`grep -r "root@" /etc/cron* ~/.ssh 2>/dev/null`); and that you have console access. Then add `PermitRootLogin no` to `10-key-only.conf` and repeat Steps 8 to 10.

### Verification
- [ ] `sudo sshd -t` prints no errors
- [ ] `sudo sshd -T` shows `passwordauthentication no` and `kbdinteractiveauthentication no`
- [ ] A new session logs in with the key
- [ ] A new session with password only gets `Permission denied (publickey)`
- [ ] `ssh-revert.timer` is cancelled
- [ ] The original session was used to make the change and was not closed until verification passed

### Troubleshooting
| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| `sshd -t` error on the drop-in | Typo or unsupported keyword | `sudo rm -f /etc/ssh/sshd_config.d/10-key-only.conf`, then fix |
| `passwordauthentication yes` after validation | Earlier file or `Match` block sets it | Check the `sshd -T -C` output; move your file's name earlier or fix the `Match` block |
| Key login now denied | Wrong permissions (`~/.ssh` not 700, `authorized_keys` not 600, or home group-writable) or wrong key on the workstation | Fix modes, then `ssh -v` on the workstation to see which key was offered |
| `Unit sshd.service not found` | Used the binary name | Use `ssh` |
| Locked out after reload | Key login broke or reload failed | Rollback below, or use the provider's console |
| Timer reverted the config unexpectedly | Step 10c was not run within 30 min | Re-apply Step 6 and Step 9, then run Step 10 |

### Rollback
From the original session (or the provider's console if that is gone):
```bash
sudo rm -f /etc/ssh/sshd_config.d/10-key-only.conf
sudo sshd -t && sudo systemctl reload ssh
sudo sshd -T | grep -Ei '^(passwordauthentication|kbdinteractiveauthentication) '
sudo systemctl stop ssh-revert.timer 2>/dev/null; true
```
Expected after rollback: the values you recorded in Step 2 before the change. On the sample server in `samples/sample-sshd-T-before.txt` that is `passwordauthentication yes` and `kbdinteractiveauthentication no`. If your Step 2 output differs, trust your Step 2 output.

If the server is unreachable over SSH, use the provider's console and run the same commands there.

### Escalation
| Situation | Contact | Method |
|-----------|---------|--------|
| Cannot reach the server by SSH and console is not available | Hosting provider support | Provider's support channel |
| Unsure whether root login is needed by automation | Owner of that automation | Team channel |

### History
| Date | Run By | Notes |
|------|--------|-------|
| 2026-12-24 | Dry run (no server access) | Created runbook, audit script, drop-in, and sample inputs. Not executed on a live server. |
