# SER releases

## 1.0.0

Build SCP:SL events, commands and game modes without compiling a plugin.
SER 1.0 includes the server plugin, validated examples, the documentation
website, SER Blocks and VS Code extension **1.7.0**.

This release targets **SCP:SL 14.2.8**, **LabAPI 1.1.7** or **EXILED 9.15.2**.
Install `SER.dll` for LabAPI or `SER-Exiled.dll` for EXILED, then restart.
Install only one. Back up your scripts, databases and custom configs first.
See [installation](docs/getting-started/installation.md) and the
[1.0 upgrade guide](docs/guides/upgrading-to-1-0.md) before replacing an older build.

### Writing scripts

- Use events, custom commands, functions, callbacks, loops, player targets,
  collections and object properties in `.ser` or `.txt` files.
- Keep independent event or command sections in one file. SER checks the
  changed file before running it and keeps its last working version if an
  edit fails to load.
- `serhelp` searches methods, events, flags, keywords and properties.
  `serstatus` shows failed files, name conflicts and disabled paths.
- Optional integrations include ProjectMER, UCR, Callvote and EXILED events.
  Audio, custom roles, HTTP, Discord, configs and databases are available
  from scripts. Only install the optional frameworks your scripts use.

### Safer scripts and clearer errors

- Endless function calls and chains of scripts starting each other now stop
  with an error instead of exhausting the server's stack.
- A loop that runs for five seconds without a pause stops with advice to add
  a `wait`. Keep `safe_scripts` on: long loops also give the server time to
  work between passes. `attempt` cannot catch these safety stops.
- Very deeply nested lines, incomplete math, duplicate function names,
  extra words and wrong function argument counts are reported when loading.
- Errors distinguish a script that failed to load from one that SER refused
  to start. Callbacks in files with several sections show the file's line.
- A player command whose source is unknown keeps player permission checks.
  Setting `is_enabled: false` turns SER off and its commands explain why.

### Values, functions and stored data

- Text stored or returned from a function keeps the values it had at that
  moment. Loop variables and `ephm` values restore an earlier variable with
  the same name when they finish.
- `is`, `isnt`, `and` and `or` work in assignments and braces. Equality also
  works for players, references and collections.
- Collections can hold different kinds of values. `Dict.Add` replaces an
  existing key. Invalid collection indexes give a script error.
- Numbers use a dot on every server. `-> round` uses the same rounding as
  `Round`. Numeric comparisons with numeric text compare the numbers.
- Database dates, durations and large whole numbers survive a restart.
  Writes replace the saved file only after the new data is ready. Older
  database files still load; names such as `sub/scores` create their folder.
- Unquoted numbers and booleans from custom configs retain their types.
  Quoted values stay text.
  Circular aliases and configs that expand too far give a script error.

### Game and integration fixes

- Item drops reject items a player no longer owns. `ParsePlayers` finds the
  current owner. SCP target and observer lists contain no duplicates.
- The short forms of `SetAHP` and `SpawnPickupRoom` work. `UnlockElevator`
  without a reason clears every lock. `SetGroup` rejects unknown groups;
  a player without a group has empty `groupName` text.
- Speakers reject duplicate names and can be recreated after destruction.
  `PlayerCassie` offers an optional glitch scale. Countdown broadcasts stop
  for players who leave, and gates cannot be pried during their animation.
- Callvote failures can be handled with `attempt`. Waiting for a vote has a
  time limit and a vote without votes returns `none`.
- UCR and ProjectMER failures give script errors. Discord accepts supported
  Discord webhook hosts and hides webhook tokens in errors. Network errors
  include a limited part of the reply to help diagnose failures.
- `Text.Replace` accepts an empty search without throwing. `Text.Pad`
  checks its length. `WarheadInfo timeToDetonation` accepts the old spelling
  too. Method and property help now explains several previously wrong units
  and defaults.

### Commands and examples

- Running an event or command checks its file without scanning every script.
  Name conflicts are reported at startup and on `serreload`.
- Command cooldowns and use limits survive a player reconnecting. Methods
  and flags added by other plugins survive a round restart.
- Backup files, disabled folders, data folders and linked folders are
  skipped. An unreadable folder does not prevent other scripts from loading.
- The Event Pack restores round lock and friendly fire, includes ammo and
  offers `event reset`. Set `$normalFriendlyFire` to your usual value.
- Spawn protection, Safe Start, radio, generator, healing and zombie
  examples have corrected event timing and round cleanup. Door examples
  only unlock doors they locked. The old `painkillerHigh` example is removed.
- Staff examples name the permissions they need at the top of each file.
  `serexamples` preserves existing files; replace old copies yourself after
  backing up your edits.

### Editors and documentation

- SER Blocks works offline and shares its language data with VS Code and
  the website. Messages can contain quotes, braces and backticks.
- Replacing blocks asks first and supports Undo. Damaged project files leave
  the current workspace available. Blocks warns about actions that trigger
  their own event and lets you jump from a problem to its block.
- VS Code saves the Blocks workspace between sessions and offers event
  variables, argument suggestions, hovers and corrected syntax colours.
  See the [extension changelog](VS%20Code%20Extension/CHANGELOG.md).
- The website includes tutorials, a searchable reference, downloadable
  examples, the embedded editor and machine-readable documentation.
  The installation guide covers every setting and LabAPI permissions.

### Release files

- Both DLLs include their license notices. Startup and `serstatus` show
  the build version so bug reports can identify the installed file.
- Release packaging verifies both plugin builds, embedded help and examples,
  the editors, the VSIX and the production website. It includes a website
  archive, source/build information and SHA-256 checksums.
- The plugin and extension have separate version numbers: **SER 1.0.0** and
  **extension 1.7.0**. Install the supplied VSIX to use this extension build.
