#!/usr/bin/env bash
set -euo pipefail
mkdir -p data/samples tmp_sample

# 优先用 npm 依赖内置的 ffmpeg，评审机无需安装系统 ffmpeg
FFMPEG="$(node -e "process.stdout.write(require('ffmpeg-static'))" 2>/dev/null || echo ffmpeg)"

gen() { # $1=序号 $2=视频源 $3=音频频率 $4=音量
  "$FFMPEG" -y -f lavfi -i "$2" -f lavfi -i "sine=frequency=$3:sample_rate=44100" \
    -filter_complex "[1:a]volume=$4[a]" -map 0:v -map "[a]" -t 6 \
    -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac "tmp_sample/c$1.mp4"
}

gen 1 "testsrc2=size=1280x720:rate=30" 440 0.2
gen 2 "smptebars=size=1280x720:rate=30" 880 0.9
gen 3 "mandelbrot=size=1280x720:rate=30" 660 0.5
gen 4 "testsrc=size=1280x720:rate=30" 1320 1.0
gen 5 "color=c=darkred:size=1280x720:rate=30" 220 0.05

for i in 1 2 3 4 5; do echo "file 'c$i.mp4'"; done > tmp_sample/list.txt
"$FFMPEG" -y -f concat -safe 0 -i tmp_sample/list.txt -c copy data/samples/sample.mp4
rm -rf tmp_sample
echo "OK -> data/samples/sample.mp4"
