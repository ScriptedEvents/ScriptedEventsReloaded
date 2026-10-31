# Prepare a release

The release package contains both plugin DLLs, examples and guides, SER Blocks,
the VS Code extension, a production website archive, build information, license
notices and checksums. Publishing each service is a separate action after these
files have been reviewed.

## Build the candidate

Use PowerShell 7, the SDK in `global.json`, Node 22 or newer, and the reference
DLLs described in [CONTRIBUTING](../../CONTRIBUTING.md). Commit the intended
changes and use an empty output directory:

```powershell
./tools/package-release.ps1 -OutputDirectory ./artifacts/release-1.0
```

For a local review before committing, add `-AllowDirty`. `BUILD-INFO.json` marks
that package as dirty and records its base commit, changed paths and source
fingerprints. Rebuild from the final committed tree before publishing.
`-SkipDependencyInstall` reuses installed Node dependencies; use it only after
installing all three lockfiles with `npm ci`. NuGet restore always runs.

Packaging builds EXILED first and LabAPI last. Each host is compiled twice:
the first pass writes its XML help, and the second embeds the current help.
The resource check compares the embedded XML with the compiler output and
checks the shipped examples, libraries and license notices. It fails if help
is missing or stale. API help comes from the restored NuGet package paths,
including when `NUGET_PACKAGES` points outside the default cache.

The same command runs the editor and extension checks, symbol-search tests,
console-bridge tests, website build and machine-readable documentation check.
The plugin's informational version includes the source commit; dirty review
packages add `.dirty`. Startup and `serstatus` display it.

## Test on a server

Check a clean server with the intended game and loader versions. Test both
host builds before claiming both are supported. The build's script check
proves that examples compile; it does not prove every game interaction works.

- Confirm startup, `serhelp start`, `serstatus` and script reload.
- Exercise events, custom commands, functions, callbacks and round restarts.
- Test stopping a script during a wait and a network request.
- Test permissions and reconnect limits with a real player.
- Check optional integrations only with the matching framework installed.
- Open the packaged Blocks editor and VSIX; save and reload a project, export
  a script and verify that it loads on the server.

Record the exact hosts, versions, checks and remaining limits with the release.
Do not treat a DLL build as a running EXILED test.

## Publish the reviewed files

1. Make descriptive commits by area, push the final tree and tag it `v1.0.0`.
   Build from that tree and verify `BUILD-INFO.json` has `dirty: false` and
   the intended commit. Check every file against `SHA256SUMS.txt`.
2. Create the GitHub release using the changelog and upgrade guide. Upload all
   files in the package directory, including both notices, build information
   and checksums. Set it as a stable release when publishing 1.0.
3. Confirm the Documentation workflow deployed that same commit. Open the
   tutorials, release notes, reference search, examples and Blocks on the site.
4. Publish extension 1.7.0 using the workflow in CONTRIBUTING. Verify the
   Marketplace version and install it in a clean VS Code profile. Until it is
   available there, tell users to install the release's VSIX.

Finish implementation work with:

```powershell
dotnet build SER.csproj -c Release --no-restore
```

Confirm the package DLL still matches that output. Keep checksums with the
package; a later rebuild can produce different bytes.
