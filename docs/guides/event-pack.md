# Event Pack: Deathmatch and Duel

The build-validated `EventPack` examples provide whole-round events operated
through one Remote Admin command. The first version contains Deathmatch and
Duel and uses only built-in SER/LabAPI features. It does not require
Callvote, EXILED, ProjectMER, UCR, or another optional integration.

## Enable the pack

1. Run `serexamples` in the server console after installing the current `SER.dll`.
2. Open the generated `Example Scripts` directory.
3. Rename the `#EventPack` directory to `EventPack`. Renaming the directory
   enables the manager and both workers together. Removing `#` from a file
   inside the folder does nothing while the folder name still starts with `#`.
4. Open `EventPack/eventManager.ser` and set `$normalFriendlyFire` to the same
   value as `friendly_fire` in your `config_gameplay.txt` (`false` by default).
   The pack puts friendly fire back to this value after every event.
5. Run `serreload` and check `serstatus`.
6. Grant event organizers the `serverevent.manage` permission. See
   [Remote Admin permissions](../getting-started/installation.md#remote-admin-permissions).

> **Warning:** turn off other scripts that change roles, items or the warhead
> while you run events, for example the `customRoles`, `automaticWarhead`,
> `hotPotato` and `zombieInfection` examples. They keep reacting during an
> event and can spoil it.

Do not enable only `eventManager.ser`. The manager deliberately refuses to
start an event when its worker is unavailable.

## Administrator commands

Use these commands in Remote Admin or the server console:

```text
event list
event status
event stop confirm
event reset
```

`event stop confirm` announces the cancellation and restarts the round. The
confirmation word protects against an accidental restart.

`event reset` turns round lock off and sets friendly fire back to
`$normalFriendlyFire`. Use it if a round with an event ended some other way,
for example when staff restarted the round by hand (see
[Safety behavior](#safety-behavior)).

Events can start only in the pre-round lobby. A player-backed administrator who
runs the command is treated as the organizer and excluded from the participant
list. A command run from the server console includes every eligible player.
Overwatch players, NPCs, and dummies are always excluded. At least two
participants are required. Each worker checks the connected participant count
again after starting the round. If fewer than two remain, the event announces
the cancellation and safely restarts the round before assigning match roles or
loadouts.

## Deathmatch

The complete syntax is:

```text
event start deathmatch [ffa/team] [lcz/hcz/entrance] [weapon]
```

All options are optional. The safe default is `ffa hcz GunAK`. Examples:

```text
event start deathmatch
event start deathmatch ffa lcz Shotgun
event start deathmatch team entrance GunE11SR
event start dm team hcz SCP127
```

Supported weapon names and short forms are: AK, E11, Crossvec, FSP9, Logicer,
Shotgun, Revolver, COM15, COM18, COM45, FRMG0, A7, Particle, Micro, Jailbird,
SCP127, and SCP1509. The manager validates every option before changing the
round. Every player gets spare ammunition for each gun type, so any listed
weapon can reload.

FFA uses one human role and turns friendly fire on. Team mode balances players
between NTF and Chaos and turns friendly fire off. When one team wins, its
survivors are moved to one room (in HCZ, the Blue team's start room), changed
to a common role, and fight a final FFA.

In FFA and the final, players on the same side kill each other, so the game
may count those kills as team kills. If your server uses the game's team-kill
protection, check that it will not kick or ban event players.

## Duel

Use one of the following:

```text
event start duel
event start duel Jailbird
event start duel SCP1509
```

Jailbird is the default. The script randomizes the queue. The winner of each
90-second duel stays in the arena and meets the next challenger. A timeout is
resolved by remaining health; equal health is resolved randomly. Disconnecting
players are skipped or forfeit their current duel.

## Safety behavior

Both events lock the round, disable normal respawn waves and LCZ
decontamination, lock the warhead, remove unrelated pickups, and force late or
excluded players into Spectator. Overwatch staff stay in Overwatch. Every event
has time limits and a top-level error handler.

Normal completion, `event stop confirm`, and runtime errors all end the same
way: the pack turns round lock off, sets friendly fire back to
`$normalFriendlyFire`, and restarts the round. The restart clears temporary
roles, door locks, items, and the event's global values.

Round lock and friendly fire are the two settings a round restart does not
reset. If a round with an event ends any other way, for example staff restart
the round by hand or you run `serreload` or `serstopall` during an event, they
stay changed. Run `event reset` in the next lobby, or restart the server.

The build compiler validates script syntax and method contracts, but it cannot
simulate a live SCP:SL map. Before public use, run one short server smoke test
for each zone and verify the two relative spawn points inside `Lcz173` against
the exact game/map version deployed on the server.
