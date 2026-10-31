# Build-validated examples

The scripts in [`Example Scripts`](../../Example%20Scripts) are embedded in the
plugin and compiled during every build. Prefer them over copied snippets from
old releases.

## Suggested learning order

| Goal | Example |
|---|---|
| Welcome a joining player | [`welcome.ser`](../../Example%20Scripts/welcome.ser) |
| Create a player command | [`selfHealCommand.ser`](../../Example%20Scripts/selfHealCommand.ser) |
| Put several handlers in one file | [`multiSectionHandlers.ser`](../../Example%20Scripts/multiSectionHandlers.ser) |
| Track round state | [`killStreak.ser`](../../Example%20Scripts/killStreak.ser) |
| Block damage between teammates | [`friendlyFireGuard.ser`](../../Example%20Scripts/friendlyFireGuard.ser) |
| Send a round result to Discord | [`roundReport.ser`](../../Example%20Scripts/roundReport.ser) |
| Build a timed event | [`hotPotato.ser`](../../Example%20Scripts/hotPotato.ser) |
| Track player data during a round | [`coinTracker.ser`](../../Example%20Scripts/coinTracker.ser) |
| Create custom roles | [`customRoles.ser`](../../Example%20Scripts/customRoles.ser) |
| Build a larger multi-event system | [`zombieInfection.ser`](../../Example%20Scripts/zombieInfection.ser) |
| Run whole-round administrator events | [`EventPack`](../../Example%20Scripts/EventPack) |

Generate disabled copies on a server by running this in the server console:

```text
serexamples
```

Remove the leading `#` from a file name (or copy it to a name without `#`),
make sure no other script has the same name, and run `serreload`. The Event
Pack is a folder: rename the `#EventPack` folder instead, as described in
[Event Pack: enable the pack](event-pack.md#enable-the-pack).

`serexamples` does not overwrite files that already exist. After updating SER,
delete your old copies and run it again to get the current versions.

Some examples cancel or change game events with `IsAllowed`:
`friendlyFireGuard.ser`, `914Effects.ser`, `chaosCoin.ser` and
`limitScp173Movement.ser`. They work only with SafeScripts turned off in
[SER's settings](../getting-started/installation.md#ser-settings). With
SafeScripts on, for example, `friendlyFireGuard.ser` still tells the attacker
that friendly fire is disabled, but the damage happens anyway.

Examples demonstrate current syntax, but they are not configuration templates
for every server. Review permissions, ranks, external URLs, audio paths,
cooldowns, and gameplay effects before enabling one.

Staff commands such as `doorrestart`, `surfacesmite`, `scanfacility` and
`whois` need a `serexamples.*` permission named at the top of each file. Grant
it as described in
[Remote Admin permissions](../getting-started/installation.md#remote-admin-permissions).
