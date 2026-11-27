# Шаг 3: кадры PNG → видео MP4 (4K-мастер и 1080 для телефона/Reels), звук — исходный без пересжатия.
# Без -shortest: звук на 0,04 с короче видео, с ним терялись кадры (76 и 73 из 77).
# Запуск: powershell -File encode.ps1 <рабочая папка> <стиль: dark|light>
param(
    [Parameter(Mandatory = $true)][string]$Work,
    [Parameter(Mandatory = $true)][string]$Style
)

$ffmpeg = "C:\Users\User\tools\ffmpeg\ffmpeg-9.0.2-full_build\bin\ffmpeg.exe"
$source = "C:\Users\User\Downloads\IMG_2181.MOV"
$output = Join-Path $PSScriptRoot "..\output"
New-Item -ItemType Directory -Force $output | Out-Null
$frames = Join-Path $Work "out-$Style\f%03d.png"
$tags = @("-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv")

# 4K-мастер 2160×3840, как исходник. Зерно на фоне дорого по битрейту: без потолка CRF 16 давал 128 Мбит/с
& $ffmpeg -v error -y -framerate 24 -i $frames -i $source -map 0:v -map 1:a -c:v libx264 -preset slow -crf 18 -maxrate 40M -bufsize 40M -pix_fmt yuv420p @tags -c:a copy -movflags +faststart (Join-Path $output "IMG_2181_studio-$Style`_4k.mp4")

# 1080×1920 для телефона и Reels
& $ffmpeg -v error -y -framerate 24 -i $frames -i $source -map 0:v -map 1:a -vf "scale=1080:1920:flags=lanczos" -c:v libx264 -preset slow -crf 18 -maxrate 12M -bufsize 12M -pix_fmt yuv420p @tags -c:a copy -movflags +faststart (Join-Path $output "IMG_2181_studio-$Style`_1080.mp4")
