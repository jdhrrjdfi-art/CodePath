param(
  [Parameter(Mandatory=$true)][string]$Archive,
  [Parameter(Mandatory=$true)][string]$Destination,
  [string]$LicenseDestination,
  [string]$DependenciesArchive
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = (Resolve-Path -LiteralPath $Destination).Path.TrimEnd([IO.Path]::DirectorySeparatorChar)
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
$dependencyZip = $null
try {
  $allEntries = @($zip.Entries)
  if ($DependenciesArchive) {
    $dependencyZip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $DependenciesArchive).Path)
    $allEntries += @($dependencyZip.Entries)
  }
  $entries = @($allEntries | Where-Object { $_.Name -eq 'llama-server.exe' -or $_.Name -match '^[a-zA-Z0-9_.-]+\.dll$' })
  if (!($entries | Where-Object Name -eq 'llama-server.exe')) { throw 'Missing runtime executable' }
  if (@($entries.Name | Select-Object -Unique).Count -ne $entries.Count) { throw 'Duplicate runtime entry' }
  foreach ($existing in Get-ChildItem -LiteralPath $root -Force) {
    if (($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $existing.PSIsContainer -or $entries.Name -notcontains $existing.Name) { throw 'Unlisted existing runtime file; retained' }
  }
  foreach ($entry in $entries) {
    if ($entry.Name.Contains('..')) { throw 'Invalid runtime filename' }
    $target = [IO.Path]::GetFullPath((Join-Path $root $entry.Name))
    if (!$target.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Target outside runtime directory' }
    if (Test-Path -LiteralPath $target) {
      $algorithm = [Security.Cryptography.SHA256]::Create()
      $stream = $entry.Open()
      try { $expected = [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '') }
      finally { $stream.Dispose(); $algorithm.Dispose() }
      $actualAlgorithm = [Security.Cryptography.SHA256]::Create()
      $actualStream = [IO.File]::OpenRead($target)
      try { $actual = [BitConverter]::ToString($actualAlgorithm.ComputeHash($actualStream)).Replace('-', '') }
      finally { $actualStream.Dispose(); $actualAlgorithm.Dispose() }
      if ($actual -ne $expected) { throw 'Existing runtime differs from the verified archive; retained' }
    } else {
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $false)
    }
  }
  if ($LicenseDestination) {
    $license = @($zip.Entries | Where-Object FullName -eq 'LICENSE-LLVM-OpenMP')
    if ($license.Count -ne 1 -or $license[0].Length -lt 200 -or $license[0].Length -gt 32000) { throw 'Required OpenMP license not found' }
    $licenseRoot = (Resolve-Path -LiteralPath $LicenseDestination).Path
    if ((Get-Item -LiteralPath $licenseRoot).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked license directory refused' }
    $target = Join-Path $licenseRoot 'openmp.txt'
    $stream = $license[0].Open()
    $reader = New-Object IO.StreamReader($stream)
    try { $content = $reader.ReadToEnd() } finally { $reader.Dispose(); $stream.Dispose() }
    if (Test-Path -LiteralPath $target) {
      if ((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked license refused' }
      if ([IO.File]::ReadAllText($target) -ne $content) { throw 'Existing license differs; retained' }
    } else { [IO.File]::WriteAllText($target, $content) }
  }
} finally { if ($dependencyZip) { $dependencyZip.Dispose() }; $zip.Dispose() }
