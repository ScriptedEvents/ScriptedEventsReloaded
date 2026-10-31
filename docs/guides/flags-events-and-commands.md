# Flags, events, and commands

A flag binds a script section to a trigger. Put the declaration first, followed
by any `--` options and then executable instructions.

One file may contain multiple sections. Each new `!--` declaration starts the
next section, and every section may have one major behavior flag.

Discover the current flags with:

```text
serhelp flags
serhelp CustomCommand
serhelp OnEvent
```

## Custom commands

```ser
!-- CustomCommand healme
-- availableFor Player RemoteAdmin
-- requireSender
-- description "Heals the command sender."
-- cooldown 30s

Heal @sender 25
Reply "You have been healed."
```

`-- requireSender` prevents execution when no player-backed `@sender` exists.
Use it whenever the script depends on a player sender. It cannot be combined
with the `Server` console.

Command arguments become local literal variables:

```ser
!-- CustomCommand announce
-- availableFor Player RemoteAdmin
-- requireSender
-- neededPermission announce.use
-- cooldown 30s
-- arguments message

Broadcast @all 8s "{$message}<br> - {@sender -> name}"
```

> **Warning:** without `-- neededPermission` or `-- neededRank`, every player
> could use this command to broadcast any text to everyone. Grant
> `announce.use` only to the groups that should have it. See
> [Remote Admin permissions](../getting-started/installation.md#remote-admin-permissions).

Players must put a message with spaces in quotes: `.announce "Hello everyone"`.

An argument ending with `?` is optional. Required arguments must come first.
Permissions, ranks, cooldowns, and use limits are documented by
`serhelp CustomCommand`.

## Game events

```ser
!-- OnEvent Joined
-- require @evPlayer

Broadcast @evPlayer 8s "Welcome to the server!"
```

Use `serhelp events` to browse categories and `serhelp EventName` to inspect
injected variables and cancellability.

`-- require` silently skips the section when a required event variable is
absent:

```ser
!-- OnEvent Death
-- require @evPlayer @evAttacker

Print "{@evAttacker -> name} killed {@evPlayer -> name}"
```

If absence is a case the script should handle, omit that variable from
`-- require` and test it with `VarExists`.

Only an event reported as cancellable can be cancelled:

```ser
!-- OnEvent Dying
-- require @evPlayer

if {@evPlayer -> role} is "Tutorial"
    IsAllowed false
    stop
end
```

`IsAllowed false` changes the game event. `stop` prevents later SER
instructions in this section from running. Put `IsAllowed` before any `wait` or
other pause.

> **Warning — SafeScripts and event cancellation:** `IsAllowed` cannot cancel
> the current event while SafeScripts is on, which is the default. The safety
> pause lets the game continue the event before the script can change it. Keep
> SafeScripts on for general scripts. If a script must cancel an event, turn it
> off in [SER's settings](../getting-started/installation.md#ser-settings) only
> after checking every active script for loops that can freeze the server.

### Change a hit's damage

In a `Hurting` script, change the damage amount to keep the hit's original
attacker:

```ser
!-- OnEvent Hurting
-- require *evDamageHandler

*evDamageHandler -> damage = 25
```

> **Warning — SafeScripts and hit damage:** this changes the current hit only
> with SafeScripts off and before any `wait` or other pause. With SafeScripts on,
> the hit continues before the script can change it. Keep SafeScripts on for
> general scripts; turn it off in
> [SER's settings](../getting-started/installation.md#ser-settings) only after
> checking every active script for loops that can freeze the server.

Only standard damage handlers have a damage amount to change. Other handlers
return an error if you try to set this property.

## ProjectMER events

When ProjectMER is installed:

```ser
# requires ProjectMER
!-- OnPMER SchematicSpawned
-- require *evSchematic

Print "Spawned {$evName}"
MER.PlayAnimation *evSchematic "Open"
```

Run `serhelp pmerevents` to list events exposed by the installed ProjectMER
version.

## UncomplicatedCustomRoles events

UCR 9.6.0 or newer can start scripts when a custom role changes state:

```ser
# requires UncomplicatedCustomRoles 9.6.0 or newer
!-- OnUCR Spawned
-- require @evPlayer *evRole

Hint @evPlayer 5s "UCR role: {*evRole -> name}"
```

Run `serhelp ucrevents` to list the events exposed by the installed UCR
version. Use `IsAllowed false` in `Registering` or `Spawning` to stop that
action. This works only with SafeScripts turned off.

## Other flags

| Flag | Purpose |
|---|---|
| `OnCRole` | React to a SER custom role being assigned or removed |
| `OnCustomTrigger` | React when the `Trigger` method fires a matching name |
| `InteractableToyEvent` | React to a SER interactable toy |
| `Function` | Legacy cross-file function script called by `RunFunc` |

Prefer inline functions for new logic contained in one file.

Name each legacy function and call it by that name, including when the file
contains other sections:

```ser
!-- Function HandleDoor
-- argument *door

LockDoor *door NoPower
```

Use `RunFunc HandleDoor *door`. Function names are globally unique. Unnamed
legacy functions remain callable by their file or section name.

Existing bindings reload their script before the next execution. After adding or
removing bindings which cannot trigger yet, run `serreload` (or restart the round)
and inspect `serstatus`.

Next reference: [functions, variable lifetimes, and errors](../language/functions-scopes-and-errors.md).
