param(
    [ValidateRange(1, 2147483647)]
    [int]$Limit = 20
)

$ErrorActionPreference = 'Stop'
$node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue
if (!$node) { throw 'Install Node.js before running this script.' }

$projectRoot = Split-Path -Parent $PSScriptRoot
$wrangler = Join-Path $projectRoot 'node_modules/wrangler/bin/wrangler.js'
if (!(Test-Path -LiteralPath $wrangler -PathType Leaf)) {
    throw 'Run npm install from the project root first.'
}

& $node.Source (Join-Path $PSScriptRoot 'query-local-db.mjs') $Limit
exit $LASTEXITCODE
