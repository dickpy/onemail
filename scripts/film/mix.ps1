# Run from the project root after render.cjs and effects.cjs.
# Place the original stereo score at release/film/score.wav.
param([ValidateSet('4K','1080p')][string]$Size='1080p')
$ErrorActionPreference='Stop'
$ff=if ($env:FFMPEG) {$env:FFMPEG} else {'ffmpeg'}
$dir='release/film'
$source="$dir/$Size-silent.mp4"
function Invoke-FilmEncoder {
    & $ff -loglevel error -y @args
    if ($LASTEXITCODE) {throw 'Video encoding failed'}
}
foreach ($duration in 15,60) {
    $start=60-$duration
    $fade=$duration-1
    $mix="[0:a]volume=2dB,afade=t=in:d=0.2,afade=t=out:st=${fade}:d=1[m];[1:a]pan=stereo|c0=c0|c1=c0[s];[m][s]amix=inputs=2:duration=first,volume=2[a]"
    Invoke-FilmEncoder -ss $start -i "$dir/score.wav" -f f32le -ar 48000 -ac 1 -i "$dir/$duration.f32" -filter_complex $mix -map '[a]' '-c:a' aac '-b:a' 224k "$dir/$duration.m4a"
}
Invoke-FilmEncoder -i $source -i "$dir/60.m4a" -map 0:v -map 1:a -c copy -movflags +faststart "$dir/onemail-$Size.mp4"
if ($Size -eq '1080p') {
    $cuts="select='lt(n,150)+between(n,360,479)+between(n,846,965)+between(n,1900,1989)+between(n,2760,2939)+between(n,3350,3589)',setpts=N/(60*TB)"
    Invoke-FilmEncoder -i $source -i "$dir/15.m4a" -vf $cuts -map 0:v -map 1:a -r 60 '-c:v' libx264 -crf 17 -preset veryfast '-c:a' copy -movflags +faststart "$dir/onemail-15s.mp4"
}
