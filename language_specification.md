# SCRIPTED EVENTS RELOADED (SER) - Language Spec v1.0.0

SER scripts use `.ser` by default. `.txt` has identical semantics and exists for
server hosts whose file managers do not let users open unknown file types.

Files are discovered recursively, but the base filename is a global script
identifier. Only one `example.ser` or `example.txt` may exist across the entire
SER script directory, regardless of subfolder.

## 1. Data Types & Variables

Variables must always include their specific prefix so the engine knows the data type. Create or update variables using `=`.

### The Four Data Types
From most to least used:

| Type           | Prefix | Description                                  | Examples                                         |
|----------------|--------|:---------------------------------------------|--------------------------------------------------|
| **Player**     | `@`    | Array of players                             | `@sender`, `@all`, `@evAttacker`                 |
| **Literal**    | `$`    | Numbers, text, time, booleans, colors, enums | `$age = 10`, `$time = 5s`, `$role = "Scientist"` |
| **Reference**  | `*`    | C# objects (e.g., rooms, items)              | `*spawnRoom`, `*evRoom`                          |
| **Collection** | `&`    | A list of values; one list may mix kinds     | `&inventory`, `&rooms`                           |

A variable can only hold its own kind of value. `@x = 5` or `*room = "text"` is
an error when the script loads.

### Variable Visibility and Lifetimes

SER does not have conventional lexical variable scopes. Each running script has
one local-variable table. Blocks and inline functions control value lifetime,
but do not create separate access namespaces.

* **Local (default):** Stored in the current script's local table and removed
  when that script execution finishes. (`$var = 10`)
* **Global:** Stored in the round-wide table and accessible to other scripts.
  Use `global` whenever creating or changing it; read it without the keyword.
  A local and a global cannot share the same prefix and name: `global $x = 1`
  fails while the script has a local `$x`, and `$x = 1` fails while a global
  `$x` exists.
  * Set: `global $score = 100`
  * Read: `Print {$score}`
  * Verify: `if {VarExists $myGlobal} is false`
* **Ephemeral (`ephm`):** Added to the same script-local table, so it has normal
  local visibility while alive. Its containing statement owns its lifetime and
  removes it when that statement finishes. Loops remove their ephemeral values
  after each iteration. `ephm` is therefore lifetime-limited, not lexically
  private. (`ephm $x = 1`)
* **Same name as an existing variable:** An `ephm` value or a loop's `with`
  variable may reuse the name of an existing local. When it is removed, the
  earlier variable and its value come back.
* **Function arguments:** Temporarily added to the calling script's local table
  and removed when the function call finishes. They are not stored in a separate
  lexical environment.

### Player Variable Readiness

Every player-variable read is sanitized against players that have incomplete state.
This includes disconnected players, players in the process of connecting, etc.
When a player has incomplete state, that player is removed from the variable.
This means user-defined player variables can change by themselves to avoid "ghost"
players. Players are never automatically added back.

---

## 2. Text, Math, & Syntax

### Text Interpolation & Comments

* **Basic Text:** Enclosed in double quotes (`"Hello!"`).
* **Interpolation (`{}`):** Insert variables/properties into text (`"Hello {$name}"`).
* **When `{}` is filled in:** Text keeps the values it had when it was stored or returned. Storing it in a variable, collection, dictionary, or player data, or returning it from a function, fixes the text at that moment; later changes to `$name` do not change it.
* **Escaping (`~`):** Prevent interpolation (`"var: ~{$var}"` prints `var: {$var}`). `~{` also works for a single brace (`"Press ~{ to open"` prints `Press { to open`).
* **Escaping (`` ` ``):** A backtick makes the next character normal text. Use it to put a double quote inside text (``Print "say `"hi`" now"`` prints `say "hi" now`).
* **Newlines:** Use `<br>`.
* **Comments (`#`):** Start a comment with `# ` (hash and a space). Without the space, text such as `#ff0000` is read as a color. A comment may contain quotes and brackets that are not closed, and may follow code on the same line.

### Expression Braces

Curly braces group an expression when it is used directly as part of another line. They tell the tokenizer exactly where a multi-token expression starts and ends.

* **Variables do not need braces.** Their prefix (`$`, `@`, `*`, or `&`) identifies them as complete value tokens, so these forms are valid:

  ```ser
  if $var is "value"
  Reply $var
  ```

  Braces are still required when the variable is interpolated inside text, for example `Reply "Value: {$var}"`.
* **Method calls require braces when used inline.** A method name is an ordinary word and may or may not be followed by arguments, so the tokenizer cannot reliably determine where the expression ends. Group the complete call:

  ```ser
  if {RetMethod arg} is "value"
  Reply {ServerInfo name}
  ```
* **Property chains require braces when used inline.** The chain contains multiple tokens, so group it in the same way:

  ```ser
  if {@plr -> name} is "Elektryk_Andrzej"
  Reply {@plr -> name}
  ```
* **Variable definitions already provide an expression boundary.** Do not add braces around the right-hand side:

  ```ser
  $var = "value"
  $serverName = ServerInfo name
  $playerName = @plr -> name
  ```

In short: use braces when an inline expression could otherwise be mistaken for separate line arguments; omit them for a standalone assignment or a prefixed variable whose token boundary is unambiguous.

* **Conditions can be stored or grouped.** `is`, `isnt`, `and`, and `or` work after `=` and inside braces:

  ```ser
  $count = 3
  $isThree = $count is 3
  if {$count is 3} or {$count > 5}
      Print "Matched"
  end
  ```
* **Functions cannot be called inside braces or text.** `{run $Add 1 2}` and `"Sum: {run $Add 1 2}"` are errors when the script loads. Run the function on its own line, store the result, then use the variable.
* **Nesting limit.** Braces and text nested more than 32 levels deep on one line are an error. Split the line into smaller steps using variables.

### Math Expressions

* **Operators:** `+`, `-`, `*`, `/`, `%` (Handled via NCalc 1.3.8).
* **Negative Values:** Script parsing relies on whitespace, so negatives don't need parentheses (e.g., `TPPosition @plr -37 313 -140`).
* **Percent Sign (`%`):** Divides a number by 100 (`50%` becomes `0.5`).
* **Decimals:** Use a dot for decimals and no thousands separators (`1.5`, `1000`). `1,5` and `1,000` are errors when the script loads. Durations follow the same rule (`1.5s`).
* **Broken math:** An unfinished expression such as `$x = 1 +`, or empty `()`, is reported when the script loads.
* **Printed numbers:** Numbers always print with a dot and without trailing zeros (`5`, not `5.0`), whatever the server's language.
* **Comparing with text:** When a number is compared with text that holds a number, both are compared as numbers (`5 > "10"` is false).
* **Rounding:** `-> round` and `Round` round halves away from zero (`2.5` becomes `3`).

---

## 3. Methods & Properties

### Methods (Commands)

Methods perform actions and are written in `PascalCase`.

* **Syntax:** `MethodName Arg1 Arg2` (space separated) (e.g., `Broadcast @all 5s "Hello"`)
* **Return Values:** Can be stored directly (`$name = ServerInfo name`)
* **The Wildcard (`*`):** Targets ALL of something, excluding players (`CloseDoor *`)
* **Omit Arguments (`_`):** Skip an optional argument to keep its default (`*embed = Embed.Create "Title" _ ff8800`)
* **Whole Numbers:** Arguments that need a whole number, and `repeat`, stop the script with an error when given a decimal such as `2.7`. Use `-> round` or `-> floor` first.
* **Extra Words:** Words after a finished line are an error when the script loads, for example `repeat 5 10`. A `# comment` at the end of a line is allowed.

### Properties (`->`)

Access internal data of values. Can be chained (e.g., `@plr -> name -> length -> isOdd`).

* **Player Properties:** MUST strictly be one player. Use `{AmountOf @all}` if you need a length count.
* **Reference Validity:** C# objects can become null. Always validate before use: `if {*room -> isInvalid}`.
* **Context Rules:**
* *Variable definitions:* The right-hand side is already a complete expression, so no braces are needed (`$name = @plr -> name`).
* *Inline conditions and method arguments:* Use braces for method calls and property chains (`if {RetMethod arg} is "value"`, `if {@plr -> role} is "ClassD"`). A prefixed variable can remain unbraced (`if $role is "ClassD"`).


* **Enum Conversion:** In methods, bare enum tokens work (`SetRole @plr ClassD`). In properties/conditions, enums are converted to strings (`if {@plr -> role} is "ClassD"`).

---

## 4. Control Flow & Execution

### Conditionals (`if`, `elif`, `else`)

Compare values using standard operators (`is`/`==`, `isnt`/`!=`, `>`, `<`, `>=`, `<=`, `and`/`&&`, `or`/`||`).

* *Note:* `!` and `not` are illegal.
* *Early Return:* Use `stop` to immediately end the script. `break` and `return` outside a loop or function are errors when the script loads. The exception is a `!-- Function` script, or a function that SER runs as a callback (for example through `AddEventHandler`): there, `break` and `return` outside a loop end the function.

### Loops

| Loop Type     | Description                             | Example Syntax                 |
|---------------|-----------------------------------------|--------------------------------|
| **`repeat`**  | Fixed iterations.                       | `repeat 5 with $iter`          |
| **`while`**   | Runs while condition is true.           | `while $count < 10 with $iter` |
| **`over`**    | Iterates through collections/arrays.    | `over @all with @plr`          |
| **`forever`** | Infinite loop. **Must include `wait`.** | `forever with $iter`           |

* **Loop Control:** `break` (exit loop) and `continue` (skip iteration).
* **`with` Keyword:** Assigns a name to the current item or iteration number. If a variable with that name already existed, it comes back after the loop.
* **Long loops:** If a script keeps the server busy for 5 seconds without a pause, SER stops it with an error. This works with SafeScripts on or off, and `attempt` cannot catch it. With SafeScripts on, a loop also pauses for one frame after 1000 passes or 5 ms without a pause, so short loops still finish at once. Always put a `wait` in a `forever` loop.

### Waiting & Yielding

* **`wait`:** Pause for duration (`wait 5s`, `wait 100ms`). Duration units are `ms`, `s`, `m`, `h` and `d`. Always write a unit, such as `90s` or `5m`. Clock-style times such as `1:30` or `5:00` are errors when the script loads.
* **`wait_until`:** Pause until a condition is met (`wait_until {AmountOf @all} > 0`).

---

## 5. Functions & Errors

### Functions

Define a function above the first line that runs it.
The prefix in the name defines the return type(`$Name` = literal, `@Name` = players, `*Name` = reference, `&Name` = collection, `Name` = nothing). 
Call using `run`.

```ser
func $Add with $a $b
    return $a + $b
end
$sum = run $Add 5 3
```

* `func` needs `with` before its argument names (`func $Add with $a $b`).
* Two functions in one script cannot share a name.
* `run` must pass exactly as many values as the function expects. Storing the result of a function without a prefix (`$x = run Greet`) is an error.
* Call functions on their own line, not inside `{}` or text.
* A function can call itself, but only 200 calls deep. Past that, SER stops the script with an error that `attempt` cannot catch. SER also stops scripts that start each other more than 16 times in a row without a pause.

### Error Handling

Use `attempt` and `on_error` to catch exceptions without breaking the script.

```ser
attempt
    Audio.Play "invalid speaker" "invalid clip name"
on_error with $msg
    Print "Error: {$msg}"
end
```

`attempt` does not catch SER's safety stops: a loop busy for 5 seconds, functions more than 200 calls deep, or scripts starting each other more than 16 times in a row.

---

## 6. Script Entry Points (Flags)

A file can contain multiple flagged script sections. Every `!--` declaration starts a new independent script, and its section continues up to (but not including) the next `!--` declaration. Named `--` arguments belong to the nearest flag above them.

SER reads every script file when the plugin initializes and on each round restart.
During recursive discovery, SER ignores files whose names start with `#` and
does not search directories whose names start with `#`.
Whenever a file-backed script is requested for execution, SER performs a targeted
refresh of that file before running it. This applies to `serrun`, events, callbacks,
custom commands, triggers, and calls from other scripts. Use the permission-protected
`serreload` command when you want to refresh the entire directory immediately,
including new bindings which have not had an opportunity to trigger. The complete physical file
must compile and register successfully before any active section is replaced;
otherwise SER reports the exact file error and keeps the last known-good version
active. Use `serstatus` to inspect accepted, failed, disabled, excluded, and
conflicting paths.

```ser
!-- OnEvent RoundStarted
Print "The round started"

!-- OnEvent Death
Print "A player died"

!-- CustomCommand status
Reply "The server is online"
```

The sections of a multi-section file named `roundHandlers.ser` can be addressed manually as `roundHandlers:1`, `roundHandlers:2`, and `roundHandlers:3`. A bare name is accepted only for flagless and single-section files. Only blank lines and comments may appear before the first flag in a multi-section file.

| Flag Type          | Syntax Example                                             | Description                               |
|--------------------|------------------------------------------------------------|-------------------------------------------|
| **Utility**        | *(No flags in the file)*                                   | Run manually via `serrun` or `RunScript`. |
| **Custom Command** | `!-- CustomCommand heal`<br>`-- availableFor RemoteAdmin`  | Binds the script to a custom command.     |
| **Event**          | `!-- OnEvent Dying`<br>`-- require @evPlayer`              | Triggers on a LabAPI game event.          |
| **ProjectMER**     | `!-- OnPMER SchematicSpawned`<br>`-- require *evSchematic` | Triggers on an optional ProjectMER event. |
| **UCR**            | `!-- OnUCR Spawned`<br>`-- require @evPlayer *evRole` | Triggers on an optional UncomplicatedCustomRoles event. |

* *Event Cancellation:* Use `IsAllowed false` followed by `stop` to cancel the base game event. This works only when `SafeScripts` is off in SER's config, and only before any `wait`. With the default setting (`SafeScripts: true`) the game carries on with the event before the script can stop it.
* *Event Variables:* Provided via C# reflection, but may not always exist. Use `-- require` to validate.
* *ProjectMER Events:* Use `serhelp pmerevents` to list the events exposed by the installed ProjectMER version. Schematic event values use SER's `MERSchematic` reference type and can be passed directly to `MER.*` methods.
* *UCR Events:* Use `serhelp ucrevents` to list role lifecycle events exposed by UncomplicatedCustomRoles 9.6.0 or newer. Use `IsAllowed false` in `Registering` or `Spawning` to stop that action. Like other event cancellation, this works only with `SafeScripts` turned off.

---

## 7. Quick Reference Cheat Sheet

### Top Essential Methods

| Category            | Methods                                                                                                                   |
|---------------------|---------------------------------------------------------------------------------------------------------------------------|
| **Communication**   | `Broadcast`, `Hint`, `Cassie`                                                                                             |
| **Player Control**  | `GiveItem`, `ClearInventory`, `SetRole`, `SetSize`, `GiveEffect`                                                          |
| **Health & Damage** | `Kill`, `Damage`, `Heal`, `SetHealth`, `SetMaxHealth`, `Explode`                                                          |
| **Environment**     | `CloseDoor`, `OpenDoor`, `LockDoor`, `UnlockDoor`                                                                         |
| **Movement**        | `TPPlayer`, `TPPosition`                                                                                                  |
| **Utility**         | `AmountOf`, `Take`, `Intersect`, `Random`, `Chance`, `SetRoundLock`, `SetLobbyLock`, `SetPlayerData`, `GetPlayerData`, `HasPlayerData` |

### Top Essential Events

| Event                 | Variables Provided                                         | Common Use Cases                  |
|-----------------------|------------------------------------------------------------|-----------------------------------|
| **RoundStarted**      | None                                                       | Round logic.                      |
| **WaitingForPlayers** | None                                                       | Server systems.                   |
| **Death**             | `@evPlayer`, `@evAttacker`, `$evOldRole`, `*evOldPosition` | Kill streaks, death rewards.      |
| **Hurt**              | `@evPlayer`, `@evAttacker`, `*evDamageHandler`             | Hit reactions, damage tracking.   |
| **Joined**            | `@evPlayer`                                                | Welcome messages, tutorial hints. |
| **ChangedRole**       | `@evPlayer`, `$evOldRole`, `*evNewRole`                    | Class transitions, spawn effects. |

Run `serhelp <EventName>` to see the exact variables for your server. Only `ChangingRole` gives the new role as `$evNewRole`; `ChangedRole` gives the new role object as `*evNewRole`.

### Common Scripting Patterns

**Select Random Player:**

```ser
@plr = Take @all 1
```

**Check % Chance & SCP Team:**

```ser
if {Chance 25%} and {@plr -> team} is "SCPs"
    # 25% chance to run for SCPs
end
```

**Player Data Management:**

```ser
SetPlayerData @plr "kills" 5
$kills = GetPlayerData @plr "kills"
```

**Event Cancellation:**

This works only when `SafeScripts` is off in SER's config. With the default setting the game carries on with the event before the script can stop it.

```ser
!-- OnEvent ChangingRole
-- require @evPlayer $evNewRole

if $evNewRole is "ClassD"
    # Do not allow ClassD to change roles
    IsAllowed false
    stop
end
```
