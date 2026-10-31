# Conditions and loops

## Conditions

```ser
if {@sender -> team} is "SCPs"
    Reply "SCPs cannot use this command"
    stop
elif {@sender -> health} < 50
    Reply "You are badly injured"
else
    Reply "You may continue"
end
```

Common comparisons are `is`, `isnt`, `==`, `!=`, `>`, `<`, `>=`, and `<=`.
Combine them with `and` or `or`. `!` and `not` are not condition operators in
SER. When a number is compared with text that holds a number, SER compares
them as numbers. `is` and `isnt` also compare players, references, and
collections, for example `if @evAttacker is @evPlayer`.

`stop` ends the current script immediately. Use `stop`, not `break` or
`return`, to end a script early: those two are errors outside a loop or
function. Inside a `!-- Function` script, or a function that SER runs as a
callback, `break` and `return` outside a loop end the function.

## Chance

Use the returning method inside a larger condition:

```ser
if {Chance 25%}
    Print "The roll succeeded"
end
```

Use the statement for a standalone branch:

```ser
chance 25%
    Print "The roll succeeded"
else
    Print "The roll failed"
end
```

## Fixed repetition

```ser
repeat 3 with $iteration
    Print "Iteration {$iteration}"
end
```

## Conditional loop

```ser
$count = 0
while $count < 3
    $count = $count + 1
    Print $count
end
```

## Iterate over players or collections

```ser
over @alivePlayers with @player
    Hint @player 2s "Hello {@player -> name}"
end
```

Choose the loop variable prefix to match each element.

A loop variable can reuse the name of an existing variable. After the loop,
the earlier variable and its value come back.

`repeat` needs a whole number. `repeat 2.7` stops the script with an error.

## Long-running loop

```ser
forever
    wait 1m
    Print "One minute passed"
end
```

Every `forever` loop must eventually pause using `wait`, `wait_until`, or a
method that waits. Otherwise it can freeze the server.

> **Warning:** if a script keeps the server busy for 5 seconds without a
> pause, SER stops it with an error. This happens with SafeScripts on or off,
> and `attempt` cannot catch it. With SafeScripts on, SER also pauses a loop for
> one frame after 1000 passes or 5 ms, so short loops still finish at once.

Use `continue` to skip the rest of one iteration and `break` to leave the
nearest loop.

Next: [collections](collections.md).
