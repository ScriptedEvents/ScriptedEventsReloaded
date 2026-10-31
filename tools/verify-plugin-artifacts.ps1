[CmdletBinding()]
param([string]$RepositoryDirectory = (Join-Path $PSScriptRoot '..'))

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repository = (Resolve-Path -LiteralPath $RepositoryDirectory).Path
$expectedExamples = @(Get-ChildItem -LiteralPath (Join-Path $repository 'Example Scripts') -Recurse -File -Filter '*.ser')
$sha256 = [System.Security.Cryptography.SHA256]::Create()

function Get-Hash([byte[]]$Bytes) {
    [System.BitConverter]::ToString($sha256.ComputeHash($Bytes)).Replace('-', '')
}

function Get-DocumentationFingerprint([byte[]]$Bytes) {
    $xml = New-Object System.Xml.XmlDocument
    $xml.LoadXml([System.Text.Encoding]::UTF8.GetString($Bytes))
    # Source generators may emit the same members in a different order between builds.
    $members = @($xml.SelectNodes('/doc/members/member') | Sort-Object { $_.GetAttribute('name') } | ForEach-Object { $_.OuterXml })
    $xml.SelectSingleNode('/doc/assembly/name').InnerText + "`n" + ($members -join "`n")
}

foreach ($relative in @('bin/LABAPI/net48/SER.dll', 'bin/EXILED/net48/SER-Exiled.dll')) {
    $filename = Join-Path $repository $relative
    # Loading bytes leaves the build output unlocked on Windows.
    $assembly = [System.Reflection.Assembly]::Load([System.IO.File]::ReadAllBytes($filename))
    $resources = @($assembly.GetManifestResourceNames())
    foreach ($required in @('LabApi.xml', 'Exiled.API.xml', 'Exiled.Events.xml', 'SER.LICENSE', 'SER.THIRD_PARTY_LICENSES.txt')) {
        if ($required -notin $resources) { throw "$relative is missing $required." }
    }
    foreach ($dependency in @('NCalc.dll', 'Newtonsoft.Json.dll', 'AudioPlayerApi.dll', 'NVorbis.dll', 'SharpCompress.dll')) {
        if (@($resources | Where-Object { $_.EndsWith($dependency, [StringComparison]::OrdinalIgnoreCase) }).Count -ne 1) {
            throw "$relative must embed exactly one copy of $dependency."
        }
    }
    $examples = @($resources | Where-Object { $_.EndsWith('.ser', [StringComparison]::OrdinalIgnoreCase) })
    if ($examples.Count -ne $expectedExamples.Count) { throw "$relative has $($examples.Count) examples; expected $($expectedExamples.Count)." }
    foreach ($example in $expectedExamples) {
        if (-not ($examples | Where-Object { $_.EndsWith('.' + $example.Name, [StringComparison]::Ordinal) })) {
            throw "$relative is missing example $($example.Name)."
        }
    }
    $xmlName = $assembly.GetName().Name + '.xml'
    $stream = $assembly.GetManifestResourceStream($xmlName)
    if ($null -eq $stream) { throw "$relative has no embedded $xmlName. Build twice before packaging." }
    $buffer = New-Object System.IO.MemoryStream
    try { $stream.CopyTo($buffer) } finally { $stream.Dispose() }
    $xmlPath = [System.IO.Path]::ChangeExtension($filename, '.xml')
    if ((Get-DocumentationFingerprint $buffer.ToArray()) -ne (Get-DocumentationFingerprint ([System.IO.File]::ReadAllBytes($xmlPath)))) {
        throw "$relative contains help from a different build. Build twice before packaging."
    }
    $buffer.Dispose()
    foreach ($notice in @(@{ resource = 'SER.LICENSE'; file = 'LICENSE' }, @{ resource = 'SER.THIRD_PARTY_LICENSES.txt'; file = 'THIRD_PARTY_LICENSES.txt' })) {
        $stream = $assembly.GetManifestResourceStream($notice.resource)
        $buffer = New-Object System.IO.MemoryStream
        try { $stream.CopyTo($buffer) } finally { $stream.Dispose() }
        if ((Get-Hash $buffer.ToArray()) -ne (Get-Hash ([System.IO.File]::ReadAllBytes((Join-Path $repository $notice.file))))) {
            throw "$relative contains an outdated $($notice.file)."
        }
        $buffer.Dispose()
    }
    $buildVersion = @($assembly.GetCustomAttributesData() | Where-Object { $_.AttributeType.Name -eq 'AssemblyInformationalVersionAttribute' })[0].ConstructorArguments[0].Value
    if ($assembly.GetName().Version -ne [Version]'1.0.0.0' -or $buildVersion -notlike '1.0.0+*') {
        throw "$relative has unexpected version $buildVersion."
    }
    Write-Host "Verified $relative ($buildVersion): $($examples.Count) examples, current help, five bundled libraries and both license notices."
}
$sha256.Dispose()
