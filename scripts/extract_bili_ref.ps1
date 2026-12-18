param(
    [Parameter(Mandatory=$true)][string]$Bvid,
    [string]$OutDir = ".\bili_tmp",
    [string]$Ffmpeg = "ffmpeg"
)

$ErrorActionPreference = "Stop"
$hdr = @{
    "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    "Referer"    = "https://www.bilibili.com/"
}

$view = Invoke-RestMethod -Uri "https://api.bilibili.com/x/web-interface/view?bvid=$Bvid" -Headers $hdr -TimeoutSec 15
$cid = $view.data.cid
$dur = $view.data.duration
Write-Host "Title: $($view.data.title) | CID: $cid | Duration: ${dur}s"

$play = Invoke-RestMethod -Uri "https://api.bilibili.com/x/player/playurl?bvid=$Bvid&cid=$cid&fnval=4048&qn=32" -Headers $hdr -TimeoutSec 15
$vUrl = ($play.data.dash.video | Sort-Object bandwidth | Select-Object -First 1).baseUrl
$aUrl = ($play.data.dash.audio | Sort-Object bandwidth -Descending | Select-Object -First 1).baseUrl

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Invoke-WebRequest -Uri $vUrl -Headers $hdr -OutFile "$OutDir\video.m4s" -TimeoutSec 60
Invoke-WebRequest -Uri $aUrl -Headers $hdr -OutFile "$OutDir\audio.m4s" -TimeoutSec 60

# 转 32kHz 单声道 WAV 供 GPT-SoVITS 使用，并抽帧拼联系表方便定位字幕时间轴
& $Ffmpeg -hide_banner -loglevel error -y -i "$OutDir\audio.m4s" -ac 1 -ar 32000 -c:a pcm_s16le "$OutDir\full32k.wav"
& $Ffmpeg -hide_banner -loglevel error -y -ss 0 -t $dur -i "$OutDir\video.m4s" -vf "fps=1/3,scale=384:-1,tile=4x4" -frames:v 8 "$OutDir\sheet_%d.jpg"

Write-Host "完成：音频已转为 $OutDir\full32k.wav，字幕联系表已生成在 $OutDir\sheet_*.jpg"
Write-Host "定位到区间后可用下方命令裁剪 4-6 秒参考音频："
Write-Host "  $Ffmpeg -ss <起> -to <止> -i $OutDir\full32k.wav -ac 1 -ar 32000 -c:a pcm_s16le ref.wav"
