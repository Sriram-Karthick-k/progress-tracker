# Makes the speech fixtures used by the voice-service tests and benchmarks.
# Uses the Windows built-in speech synthesiser (SAPI), so nothing is downloaded.
# Output (the generated .wav files are git-ignored; script.txt and the .txt references are kept):
#   tests/fixtures/script.txt          the 20-sentence technical script
#   tests/fixtures/clip_10s.wav/.txt   about 10 s, 16 kHz mono PCM, with the known text
#   tests/fixtures/clip_30s.wav/.txt   about 30 s
#   tests/fixtures/clip_60s.wav/.txt   about 60 s
#   tests/fixtures/pauses.wav/.txt     two phrases with a 1.2 s and a 2.5 s silence between them
#   tests/fixtures/silence.wav         3 s of digital silence
param(
  [string]$Out = (Join-Path $PSScriptRoot "fixtures")
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $Out | Out-Null
Add-Type -AssemblyName System.Speech

$sentences = @(
  "A HashMap stores key value pairs and gives average constant time lookups.",
  "When two keys collide the bucket keeps a linked list or a balanced tree.",
  "Kafka partitions a topic so that consumers in one group share the work.",
  "An idempotent consumer can process the same message twice without side effects.",
  "Sharding splits a large database across machines using a shard key.",
  "A consistent hash ring limits how much data moves when a node joins.",
  "The sliding window pattern keeps two pointers and updates a running sum.",
  "Binary search needs a sorted array and halves the range on every step.",
  "A bloom filter can say that an item is definitely absent or possibly present.",
  "The circuit breaker opens after repeated failures and protects the caller.",
  "Eventual consistency lets replicas diverge for a short time and then converge.",
  "A read through cache loads the value from the database on a miss.",
  "The singleton pattern needs careful handling of threads in Java.",
  "Dijkstra's algorithm uses a priority queue to pick the nearest unvisited node.",
  "A rate limiter can use a token bucket that refills at a fixed speed.",
  "Dependency injection passes collaborators in so that classes are easy to test.",
  "A write ahead log records each change before it is applied to the table.",
  "Load balancers spread requests and remove unhealthy servers from rotation.",
  "The time complexity of merge sort is n log n in the best and the worst case.",
  "A trie stores strings by their prefixes and makes autocomplete fast."
)
Set-Content -Path (Join-Path $Out "script.txt") -Value ($sentences -join "`n") -Encoding utf8

$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
  16000,
  [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
  [System.Speech.AudioFormat.AudioChannel]::Mono)

function New-Wav([string]$Path, [string]$Text) {
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    $synth.SetOutputToWaveFile($Path, $format)
    $synth.Speak($Text)
  } finally {
    $synth.Dispose()
  }
}

function Get-WavSeconds([string]$Path) {
  # 44-byte header, 16 kHz, 16-bit, mono => 32000 bytes per second
  return [math]::Round(((Get-Item $Path).Length - 44) / 32000.0, 1)
}

function Write-Clip([string]$Name, [int]$Count) {
  $text = ($sentences | Select-Object -First $Count) -join " "
  $wav = Join-Path $Out "$Name.wav"
  New-Wav $wav $text
  Set-Content -Path (Join-Path $Out "$Name.txt") -Value $text -Encoding utf8
  Write-Host ("{0,-10} {1,5} s  ({2} sentences)" -f $Name, (Get-WavSeconds $wav), $Count)
}

# Sentence counts chosen so the clips land near 10, 30 and 60 seconds with the default voice.
Write-Clip "clip_10s" 2
Write-Clip "clip_30s" 6
Write-Clip "clip_60s" 12

# pauses.wav: phrase A, 1.2 s silence, phrase B, 2.5 s silence, phrase C. Raw PCM is joined by hand.
function Get-Pcm([string]$Path) {
  $bytes = [System.IO.File]::ReadAllBytes($Path)
  return $bytes[44..($bytes.Length - 1)]
}
function New-SilenceBytes([double]$Seconds) {
  return New-Object byte[] ([int]($Seconds * 32000))
}
$parts = @($sentences[2], $sentences[3], $sentences[4])
$tmp = @()
foreach ($i in 0..2) {
  $p = Join-Path $Out ("_part$i.wav")
  New-Wav $p $parts[$i]
  $tmp += $p
}
$pcm = New-Object System.Collections.Generic.List[byte]
$pcm.AddRange([byte[]](Get-Pcm $tmp[0]))
$pcm.AddRange((New-SilenceBytes 1.2))
$pcm.AddRange([byte[]](Get-Pcm $tmp[1]))
$pcm.AddRange((New-SilenceBytes 2.5))
$pcm.AddRange([byte[]](Get-Pcm $tmp[2]))
function Write-WavFile([string]$Path, [byte[]]$Data) {
  $ms = New-Object System.IO.MemoryStream
  $w = New-Object System.IO.BinaryWriter($ms)
  $w.Write([System.Text.Encoding]::ASCII.GetBytes("RIFF"))
  $w.Write([int](36 + $Data.Length))
  $w.Write([System.Text.Encoding]::ASCII.GetBytes("WAVEfmt "))
  $w.Write([int]16); $w.Write([int16]1); $w.Write([int16]1)
  $w.Write([int]16000); $w.Write([int]32000); $w.Write([int16]2); $w.Write([int16]16)
  $w.Write([System.Text.Encoding]::ASCII.GetBytes("data"))
  $w.Write([int]$Data.Length)
  $w.Write($Data)
  $w.Flush()
  [System.IO.File]::WriteAllBytes($Path, $ms.ToArray())
}
Write-WavFile (Join-Path $Out "pauses.wav") $pcm.ToArray()
Set-Content -Path (Join-Path $Out "pauses.txt") -Value ($parts -join " ") -Encoding utf8
Write-Host ("{0,-10} {1,5} s  (3 phrases, pauses of 1.2 s and 2.5 s)" -f "pauses", (Get-WavSeconds (Join-Path $Out "pauses.wav")))

Write-WavFile (Join-Path $Out "silence.wav") (New-SilenceBytes 3.0)
Write-Host ("{0,-10} {1,5} s" -f "silence", 3.0)

foreach ($p in $tmp) { Remove-Item $p -Force }
Write-Host "Fixtures written to $Out"
