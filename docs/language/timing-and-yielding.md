# Timing and yielding

Yielding pauses only the current script. It does not freeze the server or other
SER scripts.

## Wait for a duration

```ser
Print "Starting"
wait 500ms
Print "Half a second passed"
wait 2s
Print "Two more seconds passed"
```

Known durations may use `ms`, `s`, `m`, `h`, or `d`. Always write the unit:
`wait 5` and clock-style times such as `5:00` are errors when the script loads.
Write `5s` or `5m` instead. For a duration calculated at runtime, use
`ToDuration`.

## Wait for a condition

`wait_until` reevaluates a condition until it becomes true:

```ser
Print "Waiting for every SCP to leave play"
wait_until {AmountOf @scpPlayers} is 0
Print "No living SCPs remain"
```

Only use a condition that can eventually change. Event data and local
references may become invalid while a script is paused, so validate them again
after a long wait when necessary.

## Yielding methods

Some integration methods yield until an asynchronous operation finishes. Their
help describes that behavior. Do not assume that a method yields from its name;
inspect it with:

```text
serhelp MethodName
```

Every `forever` loop must reach a pause on every repeating path. A branch that
repeatedly uses `continue` before the only `wait` can still freeze the server.

## When SER stops a busy script

SER stops a script with an error in these cases, with SafeScripts on or off:

- it keeps the server busy for 5 seconds without a pause, for example a loop
  with no `wait`;
- functions call each other more than 200 levels deep without finishing, for
  example a function that calls itself with no stopping condition;
- scripts start each other more than 16 times in a row without a pause, for
  example an event script that triggers its own event.

`attempt` cannot catch these stops. Fix the loop or function instead.

With SafeScripts on, SER also pauses a loop for one frame after 1000 passes or
5 ms without a pause. Short loops, such as `repeat 100` over players, still
finish at once.

Next: [commands and events](../guides/flags-events-and-commands.md).
