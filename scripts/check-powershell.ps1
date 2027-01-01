$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$snippets = @{}
$snippets['tray'] = Get-Content -Raw (Join-Path $root 'tray/windows.ps1')
foreach ($pair in @(@('monitor.mjs','script'), @('notify.mjs','toast'))) {
  $source = Get-Content -Raw (Join-Path $root $pair[0])
  $match = [regex]::Match($source, ('(?s)const ' + $pair[1] + ' = `(.*?)`'))
  if (!$match.Success) { throw "Missing script in $($pair[0])" }
  $snippets[$pair[1]] = $match.Groups[1].Value.Replace('\\','\')
}
foreach ($name in $snippets.Keys) {
  $tokens = $null
  $errors = $null
  [void][System.Management.Automation.Language.Parser]::ParseInput($snippets[$name],[ref]$tokens,[ref]$errors)
  if ($errors.Count) { throw $errors[0] }
  Write-Output "$name syntax OK"
}
