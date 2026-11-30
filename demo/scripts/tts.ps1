param([string]$Dir)
Add-Type -AssemblyName System.Speech
$lines = Get-Content -Raw -Encoding UTF8 (Join-Path $Dir 'narration.json') | ConvertFrom-Json
$out = Join-Path $Dir 'audio'
New-Item -ItemType Directory -Force $out | Out-Null
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$durations = @{}
foreach ($l in $lines) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice('Microsoft Zira Desktop')
  $s.Rate = 0
  $wav = Join-Path $out ($l.id + '.wav')
  $s.SetOutputToWaveFile($wav, $fmt)
  $s.Speak($l.text)
  $s.Dispose()
  $len = (Get-Item $wav).Length
  $durations[$l.id] = [math]::Round(($len - 44) / 48000.0, 3)
}
$durations | ConvertTo-Json | Out-File -Encoding utf8 (Join-Path $out 'durations.json')
$total = ($durations.Values | Measure-Object -Sum).Sum
"generated $($lines.Count) clips, total narration $([math]::Round($total,1)) s"
