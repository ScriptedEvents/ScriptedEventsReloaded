# Changelog

## 1.7.0

### Writing scripts

- Inside an event section, typing `@ev` now suggests the variables that event
  gives you, such as `@evPlayer` and `@evAttacker`. Hover one to see what it
  holds. Hover the event name after `!-- OnEvent` to see what the event does.
- Picking a flag right after `!--` or `--` now adds the space SER needs.
  Before, `!--OnEvent` was written and the section never ran.
- Typing `*` (every) or `&&` no longer opens a variable list, so pressing
  Enter keeps what you typed.
- Suggestions and help no longer appear inside comments or inside plain text
  in quotes.
- Argument suggestions now follow the argument you are editing, including
  methods inside `{...}` in text.
- New methods, such as the ammo and ragdoll methods, appear in suggestions
  and help.

### Colours

- Text with a backtick escape, such as ``"say `"hi`" now"``, is coloured
  correctly. Before, one escaped quote could colour the rest of the file as
  text.
- `~{...}` in text is coloured as plain text, because SER shows it as written.
- Comments after code, numbers, durations such as `5s`, and event names are
  now coloured.

### Problem checks

- `!-- OnEvent` without an event name is now reported.
- Misspelled event and flag names, such as `RoundStart`, get a warning
  before you load the script.
- A missing space after `!--` or `--` is reported.
- Messages now talk about your script, not about blocks. A new, empty file
  no longer shows a message.
- `...` inside a comment is no longer reported as a missing value.

### SER Blocks

- Messages can contain quotes, braces and backticks. Players see the text
  exactly as you typed it. Before, these characters broke the script while
  Blocks still said "Ready".
- Picking an idea, "New", or "Start with an empty workspace" now asks first,
  and Undo brings your blocks back.
- Opening a damaged or newer project no longer erases your current blocks.
- In VS Code, "New", project errors and Blockly's own questions now show
  VS Code dialogs. Before, they did nothing.
- In VS Code, your blocks are kept when you close the panel or restart
  VS Code. Running the command again shows the open panel instead of a second
  one.
- In VS Code, the button now reads "Save .ser", and the saved script opens
  beside Blocks.
- Blocks warns when an action restarts its own event, such as changing a
  role inside "when a player changes role".
- Click a problem in Script check to jump to its block. Script check stays
  visible on laptop screens, and Download says why it is turned off.
- Ideas now open at a size that fits the screen.
- "Try it on your server" now lists the steps for your script, such as the
  command to type.
- A script can no longer mix "when I run this script manually" with an event
  or command start, which SER would not run correctly.
