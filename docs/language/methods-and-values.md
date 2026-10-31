# Methods and values

Methods perform actions or calculate values. Their names use `PascalCase` or a
namespace-like dot:

```ser
Print "Server started"
Broadcast @all 5s "Welcome!"
$count = AmountOf @all
*date = Date.Current
```

Inspect the current server rather than guessing:

```text
serhelp methods
serhelp methods essential
serhelp methods Player
serhelp methods all
serhelp Broadcast
```

The specific method page describes argument order, accepted types, optional
defaults, return types, and defined errors.

## Common values

| Kind | Examples |
|---|---|
| Text | `"hello"`, `"Player: {@sender -> name}"` |
| Number | `10`, `3.5`, `25%` |
| Duration | `500ms`, `5s`, `2m`, `1h`, `1d` |
| Boolean | `true`, `false` |
| Enum | `ClassD`, `Coin`, `LczCheckpointA` |
| Color | `#ff8800` |

Text containing spaces must be quoted. Use `<br>` for a line break displayed
in SCP:SL text.

## Numbers and durations

Expressions support `+`, `-`, `*`, `/`, and `%`. Parentheses make evaluation
order explicit:

```ser
$damage = 20
$remaining = 100 - ($damage * 2)
$healAmount = Round ((100 + 50) * 25%)
Print "Remaining: {$remaining}; heal: {$healAmount}"
```

Write decimals with a dot and without thousands separators: `1.5` and `1000`.
SER rejects `1,5` and `1,000` when the script loads. Numbers always print with
a dot and without trailing zeros, so `5.0` prints as `5`.

Some arguments need a whole number, such as a count or an index. Giving them a
decimal like `2.7` stops the script with an error. Use `-> round` or `-> floor`
first. `-> round` and `Round` round halves away from zero, so `2.5` becomes `3`.

Duration suffixes `ms`, `s`, `m`, `h` and `d` are used when the number is
known in the script. Always write a suffix, such as `90s` or `5m`. SER rejects
clock-style times such as `1:30` or `5:00`.
Convert a calculated number with `ToDuration`:

```ser
$seconds = Random 10 30
$delay = ToDuration $seconds seconds
wait $delay
```

Use `# ` at the beginning of a line for a comment, or after code on the same
line. A comment may contain quotes and brackets. Comments should explain the
reason for an instruction or another non-obvious decision.

## Return values

A returning method can be stored:

```ser
$aliveCount = AmountOf @alivePlayers
@target = Take @alivePlayers 1
*room = GetRoomByName Lcz173
```

The variable prefix must be able to hold the returned type. `serhelp MethodName`
states which type is returned.

## Inline expressions

Use braces when a method call or property chain is passed inside another
instruction:

```ser
Print "Alive: {AmountOf @alivePlayers}"
Broadcast @all 5s "Room: {@sender -> roomRef -> name}"
if {AmountOf @alivePlayers} > 0
    Print "The round has players"
end
```

A standalone prefixed variable is already one complete value:

```ser
Reply $message
if $enabled is true
    Print $message
end
```

A condition can be stored, or grouped in braces:

```ser
$isEmpty = {AmountOf @alivePlayers} is 0
if {$isEmpty is true} or {AmountOf @scpPlayers} is 0
    Print "Nobody to fight"
end
```

Functions made with `func` cannot run inside braces or text. Run them on their
own line and store the result first:

```ser
func $Double with $number
    return $number * 2
end

$result = run $Double 4
Print "Result: {$result}"
```

Extra words after a finished line are an error when the script loads, for
example `repeat 5 10`.

Use `_` to retain an optional argument's default when a later argument is
needed. Use `*` as a wildcard only where the selected method documents it.

Next: [variables and properties](variables-and-properties.md).
