# Copies the local-only (not version-controlled) assets from the main Saunter
# folder into a git worktree, so the site runs there with the traveler character.
# These files are excluded from the PUBLIC repository for licence/privacy reasons
# (see docs/AI_COLLABORATION.md section 6). Copy only; never commit them.
#
#   powershell -File scripts\dev\setup-worktree.ps1 -Target C:\dev\saunter-worktrees\codex-04c-x
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [string]$Source = ''
)
$ErrorActionPreference = 'Stop'
# $PSScriptRoot is empty inside param() defaults on Windows PowerShell 5.1, so resolve it here
if (-not $Source) { $Source = (Resolve-Path (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\..')).Path }
if (-not (Test-Path (Join-Path $Target '.git'))) { throw "$Target is not a git worktree" }
$items = @(
  'public\assets\characters\traveler\traveler.vrm',
  'public\assets\characters\traveler\references'
)
foreach ($item in $items) {
  $from = Join-Path $Source $item
  $to = Join-Path $Target $item
  if (-not (Test-Path $from)) { Write-Warning "missing in source: $item"; continue }
  if (Test-Path $to) { Write-Host "exists, kept: $item"; continue }
  New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
  Copy-Item $from $to -Recurse
  Write-Host "copied: $item"
}
Push-Location $Target
try {
  $tracked = git ls-files -- 'public/assets/characters/traveler/traveler.vrm'
  if ($tracked) { Write-Warning 'traveler.vrm is tracked in this worktree: do NOT commit it to the public repository' }
} finally { Pop-Location }
Write-Host 'done. Next: npm ci'
