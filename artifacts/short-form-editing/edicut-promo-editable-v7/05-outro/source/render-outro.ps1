$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$ffmpeg = 'C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffmpeg.exe'
$ffprobe = 'C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffprobe.exe'
if (!(Test-Path $ffmpeg)) { throw "FFmpeg not found: $ffmpeg" }
node (Join-Path $root 'capture-frames.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Chrome SVG frame capture failed.' }
& $ffmpeg -hide_banner -loglevel error -y -framerate 24 -i (Join-Path $root 'frames\frame-%03d.png') -frames:v 96 -an -c:v libx264 -preset medium -crf 15 -pix_fmt yuv420p -movflags +faststart (Join-Path $root 'outro-1080p.mp4')
if ($LASTEXITCODE -ne 0) { throw 'FFmpeg failed creating the 1080p master.' }
& $ffmpeg -hide_banner -loglevel error -y -i (Join-Path $root 'outro-1080p.mp4') -vf 'scale=1280:720:flags=lanczos,setsar=1' -an -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -movflags +faststart (Join-Path $root 'outro-720p.mp4')
if ($LASTEXITCODE -ne 0) { throw 'FFmpeg failed creating the 720p copy.' }
python (Join-Path $root 'make-preview.py')
if ($LASTEXITCODE -ne 0) { throw 'Contact sheet creation failed.' }
foreach ($name in @('outro-1080p.mp4','outro-720p.mp4')) {
    & $ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,avg_frame_rate,duration,nb_frames -show_entries format=duration,size -of json (Join-Path $root $name) | Set-Content -Encoding utf8 (Join-Path $root ($name + '.probe.json'))
    if ($LASTEXITCODE -ne 0) { throw "ffprobe failed on $name" }
}
Write-Host 'Created standalone 4-second, 24fps outro masters at 1920x1080 and 1280x720.'
