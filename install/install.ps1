# Installs Agent Office v2 on Windows. No administrator rights, nothing outside your own user folder.
#   from a download:  double-click "Install on Windows.cmd"
#   in one line:      irm https://raw.githubusercontent.com/yc2049/agent-office/main/install/install.ps1 | iex
#   remove it again:  powershell -ExecutionPolicy Bypass -File install\install.ps1 --uninstall
# Anything else you add goes to install\setup.js, for example --dir FOLDER. Set AGENT_OFFICE2_OWN_NODE=1 to give
# the office a Node.js of its own even when you have one.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue' # Windows PowerShell downloads many times slower with its progress bar
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $repo = 'yc2049/agent-office'; $branch = 'main'
  $nodeDist = if ($env:AGENT_OFFICE2_NODE_DIST) { $env:AGENT_OFFICE2_NODE_DIST } else { 'https://nodejs.org/dist/latest-v24.x' }
  $name = 'Agent Office v2'

  if ($args -contains '--uninstall') {
    $dir = Join-Path $env:LOCALAPPDATA "Programs\$name"
    if (-not (Test-Path -LiteralPath (Join-Path $dir '.agent-office-v2'))) { "$name isn't installed in the usual place."; return }
    # its own Node goes first: Windows refuses that while the office runs, and then nothing else is touched
    $exe = Join-Path $dir 'node\node.exe'
    if (Test-Path -LiteralPath $exe) { try { Remove-Item -LiteralPath $exe -Force } catch { throw 'The office is still open. Close its window, wait half a minute and try again.' } }
    $shell = New-Object -ComObject WScript.Shell
    foreach ($at in [Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop')) {
      $link = Join-Path $at "$name.lnk"
      if ((Test-Path -LiteralPath $link) -and $shell.CreateShortcut($link).Arguments.Contains($dir)) { Remove-Item -LiteralPath $link; "Removed $link" }
    }
    Set-Location -LiteralPath $env:TEMP
    Remove-Item -LiteralPath $dir -Recurse -Force
    "Removed $dir"
    return
  }

  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('agent-office-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  $null = New-Item -ItemType Directory -Path $tmp
  try {
    # the files: next to this script, or else from GitHub
    $src = if ($PSScriptRoot) { Split-Path $PSScriptRoot } else { '' }
    if (-not $src -or -not (Test-Path -LiteralPath (Join-Path $src 'install\setup.js'))) {
      if ($repo -like 'YOUR-NAME/*') { throw 'This copy doesn''t know its GitHub address yet. Download the whole folder and double-click "Install on Windows.cmd" in it.' }
      "Getting $name from github.com/$repo"
      Invoke-WebRequest -UseBasicParsing "https://codeload.github.com/$repo/zip/refs/heads/$branch" -OutFile "$tmp\src.zip"
      Expand-Archive -LiteralPath "$tmp\src.zip" -DestinationPath "$tmp\src"
      $src = (Get-ChildItem -LiteralPath "$tmp\src" -Directory)[0].FullName
    }

    # Node.js: yours if it is new enough, or else a private copy, checked against nodejs.org's own list
    $own = @()
    $found = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $node = if ($found) { $found.Source } elseif (Test-Path "$env:ProgramFiles\nodejs\node.exe") { "$env:ProgramFiles\nodejs\node.exe" } else { $null }
    if ($env:AGENT_OFFICE2_OWN_NODE) { $node = $null }
    if (-not $node -or [int]((& $node --version) -replace '^v(\d+).*', '$1') -lt 20) {
      $file = $(if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'win-arm64' } else { 'win-x64' }) + '/node.exe'
      "Node.js 20 or newer isn't here, so this gets a copy just for the office from $nodeDist (about 90 MB)"
      Invoke-WebRequest -UseBasicParsing "$nodeDist/SHASUMS256.txt" -OutFile "$tmp\sums.txt"
      $sum = ((Get-Content -LiteralPath "$tmp\sums.txt" | Where-Object { $_.EndsWith("  $file") }) -split ' ')[0]
      $node = "$tmp\node.exe"
      Invoke-WebRequest -UseBasicParsing "$nodeDist/$file" -OutFile $node
      if (-not $sum -or (Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ne $sum) { throw 'The download is damaged. Try again.' }
      $own = @('--own-node')
    }

    & $node (Join-Path $src 'install\setup.js') @own @args
    if ($LASTEXITCODE) { throw 'The installation stopped. The reason is above.' }
  } finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
} @args
