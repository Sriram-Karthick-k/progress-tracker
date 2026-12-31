# One-time setup of the voice engine, run by the app (lib/voice/voiceEngine.ts) when "Set up voice engine" is pressed.
# Safe to run again: every step checks what is already done and skips it, so a stopped run carries on where it stopped.
#
# Prints, one per line (lib/voice/voiceSetupParse.ts reads these; everything else is log):
#   STEP <environment|packages|models|benchmark|done> <0-100> <what is happening>
#   ERROR <what went wrong, in words to act on>
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File voice-service\setup.ps1 [-ServiceDir <folder>]
#
# -ServiceDir is only for trying the setup in a copy of this folder; normally it is the folder this file is in.

param([string]$ServiceDir = $PSScriptRoot)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location -LiteralPath $ServiceDir

# Lines go straight to the console, not down the pipeline: a function's pipeline output would be mixed into what it returns.
function Say([string]$line) { [Console]::Out.WriteLine($line); [Console]::Out.Flush() }
function Step([string]$id, [int]$pct, [string]$message) { Say "STEP $id $pct $message" }
function Fail([string]$message) { Say "ERROR $message"; exit 1 }

# Runs a program and passes its output on line by line. Returns its exit code.
function Run([string]$exe, [string[]]$arguments, [scriptblock]$each = $null) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue" # a program that writes to stderr is not a failure by itself
    & $exe @arguments 2>&1 | ForEach-Object {
        $line = "$_"
        Say $line
        if ($each) { & $each $line | Out-Null }
    }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $previous
    return [int]$code
}

# ---- 1. environment ---------------------------------------------------------------------------------------------------

Step "environment" 2 "Looking for Python 3.13"
$python = $null
foreach ($candidate in @(@("py", "-3.13"), @("python"))) {
    try {
        $exe = $candidate[0]
        $extra = @($candidate | Select-Object -Skip 1)
        $found = & $exe @extra -c "import sys; print(sys.executable if sys.version_info[:2] == (3, 13) else '')" 2>$null
        if ($found -and (Test-Path -LiteralPath "$found")) { $python = "$found"; break }
    } catch { }
}
$venvPython = Join-Path $ServiceDir ".venv\Scripts\python.exe"
$venvOk = $false
if (Test-Path -LiteralPath $venvPython) {
    try { & $venvPython -c "import sys" 2>$null; $venvOk = ($LASTEXITCODE -eq 0) } catch { $venvOk = $false }
}
if (-not $venvOk) {
    if (-not $python) { Fail "Python 3.13 is needed once for the voice engine and was not found. Install it from python.org (tick Add python.exe to PATH), then press Set up again." }
    Step "environment" 6 "Creating the Python environment"
    if (Test-Path -LiteralPath (Join-Path $ServiceDir ".venv")) { Remove-Item -LiteralPath (Join-Path $ServiceDir ".venv") -Recurse -Force }
    $code = Run $python @("-m", "venv", (Join-Path $ServiceDir ".venv"))
    if ($code -ne 0 -or -not (Test-Path -LiteralPath $venvPython)) { Fail "The Python environment could not be created. Check that there is free disk space and press Set up again." }
}
Step "environment" 10 "The Python environment is ready"

# ---- 2. packages ------------------------------------------------------------------------------------------------------

$requirements = Join-Path $ServiceDir "requirements.txt"
$marker = Join-Path $ServiceDir ".venv\requirements.sha256"
$hash = (Get-FileHash -LiteralPath $requirements -Algorithm SHA256).Hash
$installed = $false
if ((Test-Path -LiteralPath $marker) -and ((Get-Content -LiteralPath $marker -Raw).Trim() -eq $hash)) {
    & $venvPython -c "import faster_whisper, kokoro_onnx, fastapi, uvicorn, psutil, numpy" 2>$null
    $installed = ($LASTEXITCODE -eq 0)
}
if ($installed) {
    Step "packages" 44 "The speech packages are installed"
} else {
    Step "packages" 12 "Installing the speech packages (a few minutes, once)"
    $count = 0
    $code = Run $venvPython @("-m", "pip", "install", "--disable-pip-version-check", "--no-input", "-r", $requirements) {
        param($line)
        if ($line -like "Collecting *" -or $line -like "Using cached *") {
            $script:count++
            Step "packages" ([Math]::Min(43, 12 + 2 * $script:count)) "Installing the speech packages"
        }
    }
    if ($code -ne 0) { Fail "The speech packages could not be installed. Check the internet connection and press Set up again." }
    Set-Content -LiteralPath $marker -Value $hash -Encoding ascii
    Step "packages" 44 "The speech packages are installed"
}

# ---- 3. models --------------------------------------------------------------------------------------------------------

Step "models" 45 "Checking the speech and voice models"
$code = Run $venvPython @("-I", (Join-Path $ServiceDir "fetch_models.py"), "--base", "45", "--span", "45")
if ($code -ne 0) { exit 1 } # fetch_models.py has printed the reason

# ---- 4. benchmark -----------------------------------------------------------------------------------------------------

Step "benchmark" 90 "Testing the speed on this PC"
$code = Run $venvPython @((Join-Path $ServiceDir "benchmark.py"), "--base", "90", "--span", "9")
if ($code -ne 0) { exit 1 } # benchmark.py has printed the reason

Step "done" 100 "The voice engine is ready"
exit 0
