# Scripted Events Reloaded

Write Scripted Events Reloaded (SER) scripts for SCP: Secret Laboratory
servers with colours, help on hover and suggestions as you type.

- Hover a method, keyword, flag, event or variable to see what it does.
- Get suggestions for methods, flags, events and variables, and for the
  allowed values of each method argument, such as roles or items.
- Inside an event section, `@ev` suggests the variables that event gives
  you, such as `@evPlayer`.
- See problems before you load the script, such as a missing `end`, a
  missing event name or a misspelled event.
- **SER: Open Blocks Editor** opens SER Blocks, a beginner editor that builds
  a script from blocks and guided ideas. It starts a new script; it can't open
  an existing `.ser` file.

VS Code treats `.ser` files as SER automatically. If your host only accepts `.txt`
scripts, add this to your VS Code settings so those files get SER help too:

```json
"files.associations": { "**/Scripted Events Reloaded/**/*.txt": "ser" }
```

Start with the
[SER 1.0 documentation](https://github.com/ScriptedEvents/ScriptedEventsReloaded/tree/main/docs),
or run `serhelp start` on a server to locate the active script directory and
see the first-run workflow.

## Install

If you downloaded a SER release, install the extension from its `.vsix` file:

1. Find `ser-<version>.vsix` in the release files. The Complete zip also has it
   in its `VS Code Extension` folder.
2. In VS Code, open **Extensions**, select the **...** menu, choose
   **Install from VSIX...**, and pick the file. You can also run
   `code --install-extension ser-<version>.vsix` in a terminal.
3. Reload VS Code if it asks.

## Build from source

This extension is maintained together with the main SER repository. The
extension, its Blocks editor and the standalone Blocks editor are all built
from the same SER language data that the plugin's build creates.

The editable source is in `src`. Files in `out` are generated from it and are
what VS Code loads, so do not edit them by hand.

From the repository's `Tooling` directory:

```powershell
npm install
npm run verify
```

Once these dependencies are installed, each SER build also refreshes the
extension files in this folder.

### Building does not install the extension

A normal SER build only refreshes the extension files in this folder. It does
not change the extension your VS Code uses.

To also copy the extension into VS Code during the build, add
`/p:InstallSerExtensionAfterBuild=true`:

```powershell
dotnet build SER.csproj -c Release --no-restore /p:InstallSerExtensionAfterBuild=true
```

This copies the extension to `%USERPROFILE%\.vscode\extensions\ser`. Reload
VS Code afterwards to use the new version.

To copy it somewhere else, such as a VS Code Insiders profile, also pass
`/p:SerExtensionInstallDirectory="C:\path\to\.vscode\extensions\ser"`. This
setting only changes the destination. On its own, without
`/p:InstallSerExtensionAfterBuild=true`, it copies nothing.
