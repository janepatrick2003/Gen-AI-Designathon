# Narration for the v2 walkthrough: one WAV per line of narration_v2.json, rendered with a Windows
# OneCore voice through the WinRT speech API (SSML, so pauses and pacing can be shaped), plus
# durations.json with each clip's length in seconds.
#   powershell -File tts_v2.ps1 -Dir . [-Voice "Microsoft Heera"] [-Rate 0.97]
param(
  [string]$Dir = '.',
  [string]$Voice = 'Microsoft Heera',
  [double]$Rate = 0.97,
  [string]$Script = 'narration_v2.json',
  [string]$Out = 'audio_v2'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [type]$type) {
  $task = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait() | Out-Null
  $task.Result
}

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$match = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like "$Voice*" } | Select-Object -First 1
if (-not $match) { throw "Voice '$Voice' not found. Installed: " + (([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | ForEach-Object DisplayName) -join ', ') }
$synth.Voice = $match
$synth.Options.SpeakingRate = $Rate
$synth.Options.AppendedSilence = [Windows.Media.SpeechSynthesis.SpeechAppendedSilence]::Min

$lines = Get-Content -Raw -Encoding UTF8 (Join-Path $Dir $Script) | ConvertFrom-Json
$outDir = Join-Path $Dir $Out
New-Item -ItemType Directory -Force $outDir | Out-Null
$durations = [ordered]@{}
foreach ($l in $lines) {
  # Escape XML, then turn " | " in the script into a short breath pause.
  $text = [System.Security.SecurityElement]::Escape($l.text) -replace '\s\|\s', ' <break time="350ms"/> '
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$($match.Language)'>$text</speak>"
  $stream = Await ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $size = [uint32]$stream.Size
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  $null = Await ($reader.LoadAsync($size)) ([uint32])
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  $wav = Join-Path $outDir ($l.id + '.wav')
  [System.IO.File]::WriteAllBytes($wav, $bytes)
  # WAV header: byte rate at offset 28, data length = file - 44 (PCM from WinRT).
  $byteRate = [BitConverter]::ToInt32($bytes, 28)
  $durations[$l.id] = [math]::Round(($size - 44) / $byteRate, 3)
  $reader.Dispose(); $stream.Dispose()
}
$durations | ConvertTo-Json | Out-File -Encoding utf8 (Join-Path $outDir 'durations.json')
$total = ($durations.Values | Measure-Object -Sum).Sum
"voice $($match.DisplayName): generated $($lines.Count) clips, total narration $([math]::Round($total,1)) s"
