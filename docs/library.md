# The library

The library holds the skills loadout can bring to the agent when a prompt
calls for them, including more than the host would list in full. Whether that
makes the finished work better is
[not shown](../bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07).

It is `~/.loadout/library` (or `$LOADOUT_HOME/library` when `LOADOUT_HOME` is
set), a folder no agent loads by itself.

## Skills

```bash
loadout add https://github.com/obra/superpowers   # GitHub repos, subpaths, or local dirs
loadout audit --adopt                             # copy the skills your agents already have
loadout list --sources                            # where the skills came from, as add commands
```

`loadout init --pack documents` adds a curated starter pack; `security` and
`workflow` are also available, and `--pack` can be repeated. With no flags in
an interactive terminal, `loadout init` checks for the key, asks which packs
to add, builds the index, and prints setup instructions for detected hosts. It never edits
host configs.

`add` searches up to 8 folders deep for `SKILL.md`, skipping `node_modules`,
`dist`, `build` and similar, and copies each skill into `skills/`. It then
indexes new skills for retrieval (local embeddings when the optional
`@huggingface/transformers` is installed; the first run downloads
bge-small-en-v1.5).
- It records where each skill came from (the GitHub repo and commit, or the
  local folder's path), so re-adding updates it in place.
- `list --sources` prints one `add` command per repo or folder, with the
  commits seen as a comment. It does not keep a branch or subpath, so
  re-running it adds the whole repo at its default branch.
- Same-named skills from different sources are kept side by side.
- Nothing from the repo is executed.
- Symlinks inside the searched folder are never followed; a skill whose `SKILL.md`
  is a symlink is skipped. Repos are cloned with `core.symlinks=false`.
- Oversized skills, and skills that cannot be copied, are skipped with a reason.

The library folder and its `skills/` folder may be links. A linked skill
folder inside `skills/` is not used. A running search server reads each skill
from the real folder it found at start-up: if a link takes the place of that
folder or of one above it, `load_skill` refuses it until the server restarts.

### Manual-only skills

A skill with `disable-model-invocation: true` in its `SKILL.md` stays out of
automatic ranking and `find_tools`. The hook and launcher recognize a command
at the start of the submitted text, such as `/deploy staging`, `$deploy` or
`@loadout:deploy`. Use a standalone token followed by whitespace or the end
of the message. It can hold ASCII letters, digits, `_`, `-` and inner dots; an
agent can still read a skill named otherwise by its exact key. An incidental
name, a later command or a negated request doesn't opt in. If names collide, use a distinct skill folder key from
`loadout list --json` (the `id` without `skill:`). A token matching multiple
skills by name or key cannot select a manual copy.

The flag also counts when the header around it is broken, for example when its
closing `---` is indented or missing. Without a proper closing line it is not
clear where the header ends, so a line that sets the flag counts anywhere in the
file.

Only this `SKILL.md` flag counts. Codex's own setting,
`policy.allow_implicit_invocation: false` in `agents/openai.yaml`, is not read.

This is a routing rule. [Hook events](hook.md#privacy) can come from sources
other than a person typing. The command gates selection by syntax. The
prompt itself can still go to Jev to rank other candidates or pick a tier.
An agent that knows the exact key can [read the skill over MCP](mcp.md),
including supporting files. Keep secrets outside the library.

### Adoption

`audit --adopt` inventories each host separately. It skips new copies of
manual-only skills, Claude skills set to `off` or `user-invocable-only`, and
paths disabled in Codex, even when another host lists the same source.
`name-only` remains eligible. Use `loadout add` for a deliberate import.

If a Claude settings file or Codex `config.toml` is there but cannot be parsed
or read, which includes one that is itself a symlink, the audit cannot tell
what it hides. It then skips every new copy of the skills that host lists and
refreshes only existing ones. A link that leads to no file counts as no
settings file; on Windows, one that loops counts as unreadable. Local Claude
settings are the exception in a linked worktree on Linux or macOS: they are not
read or applied there, so adopt from the main checkout.

To match hidden names to sources discovered by other hosts, the audit follows
Claude links up to the discovery depth limit. A source matches when its
`SKILL.md` is the file the Claude entry resolves to, whether the folder or only
the `SKILL.md` is a link. This check adds no listings or copies. If the search
stops early or, on Linux and macOS, cannot reach a folder, the audit warns and
skips new copies matching the hidden names. A skill folder disabled in a Codex
config also blocks new copies of the source its `SKILL.md` links to, unless
that source has its own Codex entry. If a Claude link leads to a network path
or, on Windows, cannot be inspected, or a Codex link cannot be checked, the
audit warns and that link's source may be copied. A link whose target does not
exist matches nothing and is ignored, usually without a warning. A link from
one `node_modules` folder to another counts as dependency tooling: skills
nested in it are not searched for through that link.

This is a cautious rule for new copies. It does not mean the host loads linked
manifests. Hard links and separate copies are not matched, and names are
compared as declared in the source's `SKILL.md`. On Windows, skill folders whose
paths differ only by case are treated as one.

On Windows, opening a network path can sign in to its server, so the audit does
not follow links, or paths in project config files, that lead to one
(`\\server\share`). It warns when it skips skill folders, plugins or config files
for this reason, and does not count what is in them. This includes links you
made yourself: map the share to a drive letter to have its skills counted. A
project opened by its `\\server\share` path works as usual. The prompt hook
applies the same rule when it looks for `package.json` and similar project
files. Its `git ls-files` call is not covered: git follows a project's `.git` by
its own rules.

Running adoption again refreshes a discovered folder already in the library,
including one added via a local parent folder. On Windows this parent lookup
does not probe UNC shares. Hiding a native listing does not turn off
its library copy. A manual flag added to the source takes effect in Loadout
when the copy is refreshed. A matching name alone never authorizes an update.

The audit prints changes to hide adopted skills still listed natively.
Copying alone leaves the native listing in place. The agent no longer sees a
hidden skill in its list: it gets the skill when loadout's hook adds it or when
it searches with `find_tools`. Without Jev, the hook adds nothing unless the
prompt names a skill. The audit never edits host configs, and it refuses a
`LOADOUT_HOME` outside `~/.loadout`.

For Claude Code personal skills, merge the printed JSON into
`~/.claude/settings.json`. For project skills, use the printed effective
local settings path for a Claude session started in the audited directory.
Keep other settings and existing overrides:

```json
{
  "skillOverrides": {
    "example-skill": "user-invocable-only"
  }
}
```

This hides the skill from Claude's listing while keeping `/example-skill`
available to the user. Claude does not invoke it on its own through the native
Skill tool. Overrides match skill names, so same-named skills share the
override. Entries already set to anything other than `"on"` are left out of
the printed changes, including `"name-only"`, which still lists the name.
Because [local project settings override shared project settings, which override user settings](https://code.claude.com/docs/en/settings#settings-precedence),
an effective `"on"` in a higher scope also gets a hide entry in the session's
effective local settings file.
Shared project settings come from the session directory, even when skills
are discovered in an ancestor directory. The local file also stays there on
Windows, outside Git, or when the repository root is home; otherwise it lives
at the Git root. On POSIX, a `.git` entry that is not a plain directory or could
not be inspected is not modeled (for example a linked worktree, submodule or
separate Git directory): audit reads only user/shared settings and prints no
project-local destinations. Its local settings are not read; they, or a shared
`"on"` here, may defeat personal snippets. For a linked worktree, run
`loadout audit --adopt` from the main checkout.
An existing legacy local file in the session directory is read before the
root-local file, so root-local values win. See the official
[local-file location rules](https://code.claude.com/docs/en/settings#where-claude-code-keeps-the-local-file-in-a-git-repository).
Managed settings and command-line `--settings` are not modeled; managed
values outrank everything, and `--settings` outranks these files.
Ownership is not modeled; when the Git root or its `.git` or `.claude` entry
is not owned by the user, Claude keeps the local file in the session directory
instead.
Plugin skills are unaffected by `skillOverrides`: disable the named plugins
via `/plugin` instead. This disables the whole plugin, including its other
components. The `/skills` menu also saves visibility changes to
`.claude/settings.local.json`. See the official
[Claude Code visibility settings](https://code.claude.com/docs/en/skills#override-skill-visibility-from-settings).

For Codex, merge the printed entries into `~/.codex/config.toml`, updating
an existing entry for the same path rather than adding a duplicate:

```toml
[[skills.config]]
path = "/absolute/path/to/example-skill/SKILL.md"
enabled = false
```

Already-disabled skills are left out. Restart Codex afterwards. See the official
[Codex skill configuration](https://learn.chatgpt.com/docs/build-skills#enable-or-disable-local-codex-skills).
If `CLAUDE_CONFIG_DIR` or `CODEX_HOME` is set, the audit prints that host home's
settings path instead. `--json --adopt` includes the same changes as structured
data under `disable` (`claude.sessionDirectory`, `claude.settings`,
`claude.plugins`, `codex` and `guidance`).
OpenCode and Cursor receive folder/permission guidance.

## MCP servers

MCP servers go in the library's `mcp.json` in the usual
`{"mcpServers": {...}}` shape, plus three optional loadout-only fields:
- `"description"`: used for routing;
- `"autoApprove": true`: let this server's tools run without approval prompts
  when the [launcher](launcher.md) loads it into a session;
- `"gateway": true`: make it reachable mid-session through `loadout mcp`'s
  `call_server_tool`. This is opt-in: the host approves `call_server_tool` as a
  whole, so a rule that allows it allows every tool of every gateway server.

A server without a `cwd` runs in the open project. When loadout starts it as
`npx ...` or `cmd /c npx ...`, the package does not come from the project, and
a server that is not a Node program runs in Node's own folder instead. An
absolute `cwd` changes both: the server runs there, with that folder's packages
([details and limits](../SECURITY.md#programs-loadout-starts)).

### Servers you never call

Claude Code connects your MCP servers when a session starts and puts their
instructions and tool names into its context. loadout cannot turn off a
server it did not bring; you can. In
[one user's sessions](../bench/RESULTS.md#d37-2026-12-28-in-one-users-sessions-a-median-of-13-mcp-servers-were-connected-and-one-was-called)
a median of 13 servers were connected and 1 was called.

```bash
loadout audit --usage          # Claude Code's sessions in this folder
loadout audit --usage --all    # in every project
```

This reads Claude Code's local transcripts under `~/.claude/projects` (or
`$CLAUDE_CONFIG_DIR/projects`) and prints, per server, the sessions it was
connected in, the sessions and calls that used it, and the size of its text in
a session. Then it lists the servers that were never called, largest first, and
how to turn them off. It prints no prompts, outputs, arguments or paths, and
[writes and sends nothing](../SECURITY.md#claude-code-transcripts).

- **Never called** means connected in at least one completely read session, and
  no call seen in any. A session with a skipped line or file, or without an
  answer by Claude, is not completely read, and a call in it can have been
  missed, so the report shows how many of the connected sessions were. Servers
  seen only in such sessions are listed as not known, without advice.
- **Copied calls:** a resumed or branched session can repeat earlier calls. Each
  counts once, in the session it was made in, or in the first one by file name
  if that transcript is not read.
- **Size:** the server's instructions, the names of its deferred tools with the
  descriptions and definitions sent along with them, and the definitions in a
  request, each from the first record in the main session that names the server.
  Later repeats are not in it. A definition that tool search loaded counts only
  when no earlier request was recorded with the server. The size is the median
  of the completely read sessions. Tokens are a range, from 4 to 2.7 characters
  per token, which is an assumption.
- **What it can miss:** the transcript format is Claude Code's own and changes
  between versions, so the report gives the dates it covers and the lines it
  could not read. "Connected" is inferred from the instructions and tool lists
  recorded there. Resources, prompts and calls by hooks are not counted.
  Servers whose names are the same up to a `__` count as one: `team__one` and
  `team__two` become `team`.
- **Folders it does not find:** Claude Code shortens the transcript folder of a
  path over 200 characters, and uses the name in `CLAUDE_CODE_PROJECT_DIR_NAME`
  [if you set it](https://code.claude.com/docs/en/sessions#name-the-project-directory-yourself).
  Only `--all` finds those sessions.
- **The saving is not measured.** Claude Code's
  [tool search](https://code.claude.com/docs/en/mcp#scale-with-mcp-tool-search),
  on by default, already leaves most tool definitions out until they are needed.
- **Codex** is not covered.

## Configuration

`~/.loadout/config.json` (`$LOADOUT_HOME/config.json` when set) holds the
key file location, the router (`"jev"` or `"lexical"`), the
[trial mode](hook.md#trial-journal), the tier-to-model
mapping, thresholds and caps. Only
your overrides are stored; everything else follows the defaults in
[config.ts](../src/config.ts).

`jev.model` defaults to `jev-1.13.0`, the version the thresholds were measured
with. Another [version](https://docs.typesafe.ai/models) or alias works, but
scores differ between versions: with these thresholds, 1.16.0 loaded fewer
useful skills ([C17](../bench/RESULTS.md#c17-results-2026-12-24-1160-loads-fewer-useful-skills-so-loadout-pins-1130)).
Set `needThreshold`, the score below which nothing is loaded (default 0.5),
together with the version; loadout does not adjust one to the other. For
`jev-1.16.0` the value measured is 0.3; a test on new requests did not support
the switch ([C23](../bench/RESULTS.md#c23-2026-12-26-new-requests-do-not-support-moving-to-jev-1160-in-a-study-weaker-than-planned)).
When TypeSafe rejects the version, the hook says so once per session and
`loadout doctor` names this setting. It says so on every routed prompt when the
host sends no session id, or when the file that marks the session as told
cannot be written under `~/.loadout/sessions/hook/`.

`skillFolders` defaults to `true`: `load_skill`, a skill the hook injects and, on
Codex, the hook's list show skill folders for direct access, including binary
assets. In Claude Code the list gives the `load_skill` call instead: Claude Code
guards reads outside the project, and in trials, where nobody could approve
them, [every such read was refused](../bench/RESULTS.md#c24-2026-12-26-on-one-users-real-prompts-half-got-a-helpful-skill-and-better-finished-work-is-not-shown).
For a host whose file
fence denies the library, set `"skillFolders": false`. These outputs then
offer only `load_skill` for instructions and referenced text files. Binary
files remain unavailable through `load_skill`; this setting changes guidance,
not filesystem permissions, and does not remove paths in third-party skill text.

`LOADOUT_HOME` must be absolute (on Windows, a drive-qualified path;
drive-relative, UNC and device paths are refused). An empty value uses the
home-directory fallback, which must pass the same check. The Codex plugin
forwards `LOADOUT_HOME` to its search server, so both hook and search use the
same config.

The key goes only to `https://api.typesafe.ai` unless `TYPESAFE_BASE_URL`
names another URL; a different `jev.baseUrl` in `config.json` is refused, so
a config file alone cannot send your key elsewhere. The Codex plugin also
forwards `TYPESAFE_BASE_URL` to its search server.
