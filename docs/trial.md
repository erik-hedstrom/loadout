# Running a trial on your own prompts

A trial records what loadout decides on your real prompts, so you can see whether
it finds skills the agent would have missed. What the journal stores:
[hook.md](hook.md#trial-journal).

**What leaves the machine, in shadow mode too:** in the repositories you pick, the
text of every prompt event goes to TypeSafe, with the folder, dependency and skill
data listed under [Privacy](hook.md#privacy). That includes messages from other sessions
and tasks that other agents write. Short follow-ups such as "go on" and [notices](hook.md#notices-are-not-routed) stay. Key-shaped strings are
replaced first; any other secret goes as typed. The journal itself stays local.

## Start in shadow mode (Claude Code on Windows)

Steps 1 to 3 are done once, in PowerShell. They use a loadout home of its own on the
Windows side, so a loadout in WSL is not affected.

1. In a loadout checkout, and leave it on that commit, and the plugin as installed in step 4, for the whole trial:

   ```powershell
   npm ci; npm run build; npm link
   ```

2. Point it at a file that holds only your TypeSafe key, and add the library.
   `loadout list --sources` in WSL prints the `loadout add` lines to repeat:

   ```powershell
   loadout init --key-file C:\path\to\typesafe-key.txt
   loadout add https://github.com/owner/repo
   ```

   `loadout add` also builds the embedding index on the CPU, and downloads its model
   from Hugging Face the first time.

3. In `$HOME\.loadout\config.json`, add `"trial": "shadow"`. If the file has a `model`
   inside `jev`, for example the alias `jev-latest`, remove it: it overrides the
   [version loadout pins](library.md#configuration), which the thresholds were measured with.
   `loadout trial` must now begin with `trial: shadow`. `loadout doctor` checks the key
   and the library with one Jev call; it reads user settings only, so it reports a plugin
   installed as in step 4 as not set up.

4. In **each repository you pick**:

   ```powershell
   claude plugin marketplace add erik-hedstrom/loadout   # once
   claude plugin install loadout@loadout --scope local
   loadout trial hook
   ```

   Without `--scope local` the plugin covers every project. The marketplace itself is
   listed in your user settings, which enables nothing. Merge what the last command
   prints into that repository's `.claude\settings.local.json`, next to `enabledPlugins`.
   On Windows, Claude Code keeps this file
   [per working folder](https://code.claude.com/docs/en/settings#where-claude-code-keeps-the-local-file-in-a-git-repository),
   so a git worktree needs step 4 of its own.

5. Start **new** sessions; open ones keep what they loaded. Then check both records in one
   repository or worktree at a time, because the totals cannot show that one of them lacks the hook:
   - Send a normal prompt. `loadout trial` must count it as `surfaced` or `quiet`; `keyword`
     means Jev did not answer. The `model` row must name the pinned version.
   - Ask Claude to use one of its own skills. The `opened` row must stop saying `not
     observed`, and there must be no `without a name` row.

   Until both hold, the trial measures nothing. The second check matters because no live
   session has confirmed yet that the hook receives the skill's name.
   After every check, also the last one, close all sessions and then [delete](#delete) the test
   records. The trial starts with the first [new session](#new-sessions) after the last check.

Each prompt waits for the routing although nothing is added ([latency](hook.md#latency)).
Use a current Claude Code: some older versions show the agent the hook's own tool even in shadow
([which](../bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)).

## Pause

Run this in each repository, then restart its sessions:

```powershell
claude plugin disable loadout@loadout --scope local   # `enable` resumes
```

No prompt is routed or sent while it is disabled. The separate hook still records opened
skills; `loadout trial` ignores those from sessions without a routed prompt. Setting
`"trial": "off"` is not a pause: loadout then adds skills to your sessions, unrecorded.

## Read it

`loadout trial` prints the totals per mode and changes nothing. An open counts for a
surfaced skill when it is in the same session, a subagent's included, and has the same key
or name.

- In shadow, the agent opens a skill on its own or because you asked for it in words, never
  because of loadout, and it can only open skills the host has too. A skill that is only in
  the library therefore always counts as not opened.
- A skill is listed once per session, and [again after a compaction](hook.md#when-a-skill-is-added-again).
  Shadow keeps track of what live would have added, so the same prompts and Jev answers give the
  same decisions in both. `repeats` are decisions with nothing new, for example after a compaction.
  They count in both modes.
- "Live could help" can be too low: it counts a decision as opened if any of its surfaced
  skills was, even when you found another one useful, or had asked for that one yourself.
- In live, opens through `load_skill` after loadout surfaced the skill have their own row. Reading one of
  a skill's other files with `load_skill` counts as opening the skill.
- "After" compares when the two records were written. The use hook runs in the background, so an
  open just before a decision can be recorded after it.
- `server time` is what the plugin's running server took. `process time` also includes the start of
  the process that answered instead, so do not compare the two. Neither includes the host's own part.
- Not seen: a skill you type as `/name`, one the agent reads as a file, and whether the
  agent followed injected text.

Your labels decide, not the opened share: an agent can leave a fitting skill closed and
still do the work well.

`loadout trial label` shows decisions in random order, quiet ones included, and stores your
answer. Label after the last decision is recorded, so that each has the same chance, and
before Claude Code deletes old sessions (after 30 days by default, `cleanupPeriodDays`).
`helped` and `noise` are about the surfaced skills, so they are not offered when nothing surfaced; such
labels from an older loadout do not count, and the decision is asked about again.
A skill you do not know about cannot be labelled `missed`, so that count is a lower bound.

In shadow mode `loadout claude` and `loadout codex` refuse to start.

## New sessions

Close all open sessions and start new ones, without resuming, each time you
- delete records, or
- change `"trial"` between `"off"`, `"shadow"` and `"live"`, in any direction.

loadout remembers for each session what it has surfaced. A session that goes on records `quiet` for a skill
whose earlier surfacing is deleted or was never recorded. One that ran in both shadow and live is left out.

## Stop

In each repository, run `claude plugin uninstall loadout@loadout --scope local` and remove
the `PostToolUse` block from `.claude\settings.local.json`. Then, unless you use the plugin
elsewhere, `claude plugin marketplace remove loadout`.

## Delete

Also delete a journal written by a loadout from before D30 (2026-12-26) before you start a trial. Its
shadow records say what one prompt alone would add, not what live would, and are not converted.

The journal is kept until you delete its folder. This cannot be undone:

```powershell
Remove-Item -Recurse "$HOME\.loadout\trial"
```

What TypeSafe keeps of the prompts it received is outside loadout's control.
