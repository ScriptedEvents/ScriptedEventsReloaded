# Upgrade to SER 1.0

Back up your scripts, databases and custom configs, then replace your plugin
with the matching 1.0 DLL and restart. Run `serstatus` to find files that need
attention. Read [installation](../getting-started/installation.md) for the
matching loader versions, permissions and editor installation.

Some old scripts now show errors where SER previously guessed a value or
ignored extra text. The error names the line and says what to change.

| If your script uses… | Change it to… |
|---|---|
| `1,5`, `1,000`, or `1,5s` | `1.5`, `1000`, or `1.5s` |
| `wait 5:00`, `wait 00:00:05`, or `wait 5` | A duration with a unit, such as `wait 5m` or `wait 5s` |
| `break` or `return` outside a loop or function | `stop` to end the script |
| `func $Add $a $b` | `func $Add with $a $b` |
| Extra values such as `repeat 5 10` | Only the values the statement takes: `repeat 5` |
| `SetRegeneration @plr 2 10` | `SetRegeneration @plr 2 10s` |
| A decimal where a whole number is needed, such as `repeat 2.7` | Use `-> round` or `-> floor` first |
| `global $x` when a local `$x` already exists | Give one of them a different name |
| `{run $Score}` or `"Score: {run $Score}"` | Run it first: `$score = run $Score`, then use `$score` in the text |

In `!-- Function` scripts and functions run as callbacks, `break` and `return`
still end the function. Calls must pass exactly the number of values the
function declares, and duplicate function names are rejected.

Give recursive functions a condition that stops them before 200 nested calls.
Scripts starting each other stop after 16 starts without a pause. Add a `wait`
where a repeating script should give the server time to work. Keep
`safe_scripts` on unless you need to cancel events and have checked every
active script. See [timing](../language/timing-and-yielding.md).

To use the corrected examples, back up your edits and remove the old example
copies before running `serexamples` again. It preserves files that already
exist. The staff examples `surfaceSmite`, `scanFacility` and
`playerInfoCommand` name their required permissions at the top. In the Event
Pack, set `$normalFriendlyFire` to your usual friendly-fire setting.

Update SER Blocks and install extension **1.7.0** from the supplied VSIX if
you use VS Code. The extension's version is separate from the plugin's
**1.0.0** version. The [release changelog](../../CHANGELOG.md) lists the changes.
