# Install SER and prove it works

This guide assumes you already have an SCP:SL dedicated server and know how to
install a plugin. It does not cover server hosting, ports, or Remote Admin setup.

Your goal is simple: load the correct SER build, ask it where scripts belong,
and generate working examples you can take apart.

## 1. Choose one plugin build

SER has two fully supported hosts:

| Your server uses | Install | Put it in |
|---|---|---|
| LabAPI | `SER.dll` | `LabAPI/plugins/<port>/` or `LabAPI/plugins/global/` |
| EXILED | `SER-Exiled.dll` | `EXILED/Plugins/` |

Most servers should use the LabAPI build. Install **one** of these assemblies,
never both on the same server instance.

For the SCP:SL 14.2.8 Halloween update, use LabAPI 1.1.7 or EXILED 9.15.2.
Download the matching plugin DLL from the SER release, replace your existing
DLL, and restart the server.

> Use the plugin and documentation from the same SER release. Old tutorials may
> describe names or syntax which no longer exist.

## 2. Restart and ask SER for directions

After restarting the server, enter:

```text
serhelp start
```

SER prints the exact script directory for that installation and the commands
which matter on your first day. You do not need to guess whether a particular
port or loader changes the path.

Then run:

```text
serstatus
```

If SER reports its script directory and no failed files, the plugin is ready.
The large startup logo is disabled by default; missing ASCII art is not an
installation failure.

## 3. Generate scripts worth exploring

In the **server console**, run:

```text
serexamples
```

SER creates an `Example Scripts` folder containing small commands, welcome
messages, utilities, custom roles, and complete events. Every generated file or
folder name starts with `#`, so the examples stay off until you choose one.

To turn one on, remove the leading `#` from its name (or copy it to a new name
without `#`), then run:

```text
serreload
```

The source versions live in [`Example Scripts`](../../Example%20Scripts) and
are compiled during every SER build.

## 4. Pick an editor

- Any text editor works for `.ser` and `.txt` scripts.
- The VS Code extension adds completions, hover help, signatures, diagnostics,
  and **SER: Open Blocks Editor**.
- SER Blocks is a visual way to assemble common beginner scripts. The text
  language remains the route to every SER feature.

SER is ready. Continue with [make the server say something](first-script.md)
and return to the details below only when you need them.

## Installation reference

### SER settings

SER creates its settings file the first time it loads:

| Your server uses | Settings file |
|---|---|
| LabAPI | `LabAPI/configs/<port>/SER/config.yml` |
| EXILED | Your EXILED plugin config, usually `EXILED/Configs/<port>-config.yml`. Search it for `safe_scripts` to find SER's section. |

On Windows the `LabAPI` and `EXILED` folders are inside
`%APPDATA%\SCP Secret Laboratory\`. On Linux they are inside
`~/.config/SCP Secret Laboratory/`.

| Setting | What it changes | Recommended |
|---|---|---|
| `is_enabled` | Set to `false` to turn SER off. No scripts, script events or script commands load. | `true` |
| `safe_scripts` | Slows scripts down slightly to help stop them from freezing the server. While it is on, `IsAllowed` cannot cancel events. | `true`, unless a script must cancel events and you have checked every active script |
| `send_init_message` | Prints a short SER summary in the server console when SER is ready. | `true` |
| `send_logo` | Prints the large SER logo at startup. | `false` |
| `show_contributor_badges` | Shows a temporary badge to SER contributors who have no server rank. | Your choice |
| `network_request_timeout_seconds` | How long an HTTP, Discord or IP lookup may take before SER gives up. | `15` |
| `max_network_response_bytes` | The largest reply SER accepts from those requests. | `1048576` (1 MB) |

Restart the server after you change a setting.

### Remote Admin permissions

The server console can use administrative SER commands directly. Remote Admin
groups need the matching permission:

| Permission | Commands |
|---|---|
| `ser.run` | `serrun`, `serstatus`/`serlist`, `serrunning`, `sermethod` |
| `ser.reload` | `serreload` |
| `ser.stop` | `serstop`, `serstopall` |
| `ser.docs` | `serdocs` |

`serhelp` needs no SER permission. `serexamples` works only in the server
console because it writes files.

SER asks LabAPI whether a player has a permission. A Remote Admin rank, even
`owner`, does not give these permissions by itself. On a LabAPI server, add them
in `LabAPI/configs/permissions.yml`, under the same group name your rank uses in
`config_remoteadmin.txt`:

```yaml
admin:
  inherited_groups: []
  permissions:
  - ser.run
  - ser.reload
  - ser.stop
```

`ser.*` gives every SER permission. Restart the server after you change the
file. If your server uses another permission plugin that works with LabAPI,
add the permissions there instead.

Permissions you name in a script, such as `-- neededPermission serexamples.smite`
or the Event Pack's `serverevent.manage`, are granted the same way.

### Building from source

Release maintainers: set up the game references described in
[CONTRIBUTING](../../CONTRIBUTING.md), then run these commands in the
repository folder:

```text
dotnet build SER.csproj -c Release
dotnet build SER.csproj -c EXILED
```

The results are written to `bin/LABAPI/net48/` and `bin/EXILED/net48/`.
