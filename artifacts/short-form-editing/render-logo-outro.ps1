$ErrorActionPreference = 'Stop'
$ffmpeg = 'C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffmpeg.exe'
if (!(Test-Path $ffmpeg)) { throw 'FFmpeg was not found at the configured path.' }
$filter = '[1:v]scale=w=''410+30*min(max((t-0.2)/0.8,0),1)'':h=-2:eval=frame,format=rgba,fade=t=in:st=0.20:d=0.65:alpha=1[mark];[0:v][mark]overlay=x=(W-w)/2:y=58:shortest=1,format=yuv420p,setsar=1[v]'
& $ffmpeg -hide_banner -loop 1 -framerate 24 -i (Join-Path $PSScriptRoot 'logo-outro-scene.png') -loop 1 -framerate 24 -i (Join-Path $PSScriptRoot 'logo-outro-mark.png') -filter_complex $filter -map '[v]' -t 4 -r 24 -an -c:v libx264 -profile:v high -crf 18 -pix_fmt yuv420p -movflags +faststart -y (Join-Path $PSScriptRoot 'logo-outro-45s.mp4')
if ($LASTEXITCODE -ne 0) { throw 'FFmpeg failed to create the outro video.' }
