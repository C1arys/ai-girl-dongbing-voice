// 用本机 GPT-SoVITS API 重新生成全部语音（冬冰视频里的 Claude 声线）
import fs from 'fs'
import path from 'path'
import http from 'http'
import { execFileSync, spawnSync } from 'child_process'

const ROOT = 'C:/Users/CYS/xiaoke-cc'
const VOICE_DIR = path.join(ROOT, 'assets', 'voice')
const FFMPEG = 'C:/Users/CYS/AppData/Local/Temp/gsv-tools/node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe'
const REF = 'D:/GPT-SoVITS-v4-20250529-nvidia50/ref_dongbing_claude.wav'
const PROMPT = '在走廊你的万圣节故事已经写完了，回去睡觉吧。'
const OVERRIDE = { 'Thinking...': '思考中……' }
const ALT = {
  'Overloaded. Please try again later.': '服务器过载了，请稍后再试……',
  'Your account has been suspended': '你的账号已被封禁……',
}

const EXTRA = [
  ['voice/hello.mp3', '小克上班啦～'],
  ['voice/asked.mp3', '交给 Claude 啦～'],
  ['voice/calibrated.mp3', '校准好啦～'],
  ['voice/reload.mp3', '台词和价格重新加载好啦'],
  ['voice/bye1.mp3', '下班啦～拜拜'],
  ['voice/bye2.mp3', 'Claude Code 关了，我也溜了～'],
  ['voice/bye3.mp3', '今天辛苦啦，记得早点睡'],
  ['voice/turn1.mp3', '这轮很省～'],
  ['voice/turn2.mp3', '嗯，正常发挥。'],
  ['voice/turn3.mp3', 'token 烧得也太快了...'],
  ['voice/turn4.mp3', '这轮有点贵...我 thinking 了好久...'],
  ['voice/turn5.mp3', 'user，该交钱了....'],
]

function clean(text) {
  return text.replace(/[↓↑]/g, '').replace(/QAQ/g, '……').replace(/A\//g, 'A 社').trim()
}

function synth(text, lang) {
  return new Promise((resolve, reject) => {
    const q = new URLSearchParams({
      text, text_lang: lang,
      ref_audio_path: REF, prompt_text: PROMPT, prompt_lang: 'zh',
      text_split_method: 'cut5', batch_size: '1',
      media_type: 'wav', streaming_mode: 'false', speed_factor: '1.0',
    })
    const req = http.get('http://127.0.0.1:9880/tts?' + q.toString(), res => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => {
        const buf = Buffer.concat(chunks)
        if (res.statusCode === 200 && buf.length > 2000) resolve(buf)
        else reject(new Error(`HTTP ${res.statusCode} ${buf.toString().slice(0, 200)}`))
      })
    })
    req.on('error', reject)
    req.setTimeout(120000, () => req.destroy(new Error('timeout')))
  })
}

function meanVol(file) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = (r.stderr || '').match(/mean_volume: ([-\d.]+) dB/)
  return m ? Number(m[1]) : 0
}

async function make(text, mp3) {
  const lang = /[一-鿿]/.test(text) || /^[\d\s.]+$/.test(text) ? 'zh' : 'en'
  const wav = path.join(VOICE_DIR, '_tmp.wav')
  const buf = await synth(text, lang)
  fs.writeFileSync(wav, buf)
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '64k', '-ac', '1', mp3])
  fs.rmSync(wav, { force: true })
  return meanVol(mp3)
}

const lines = JSON.parse(fs.readFileSync(path.join(ROOT, 'lines.json'), 'utf8'))
const jobs = []
const seen = new Set()
for (const l of lines) if (l.voice && !seen.has(l.voice)) { seen.add(l.voice); jobs.push([l.voice, clean(l.text)]) }
for (const [f, t] of EXTRA) jobs.push([f, clean(t)])

console.log('total jobs:', jobs.length)
let ok = 0, fail = 0
for (let i = 0; i < jobs.length; i++) {
  const [file, raw] = jobs[i]
  const text = OVERRIDE[raw] || raw
  const mp3 = path.join(ROOT, 'assets', file)
  const t = Date.now()
  try {
    let used = text
    let vol = await make(text, mp3)
    if (vol < -30 && ALT[raw]) {
      used = ALT[raw]
      vol = await make(used, mp3)
    }
    if (vol < -30) throw new Error(`静音废音 mean=${vol}dB`)
    ok++
    console.log(`[${i + 1}/${jobs.length}] ok ${path.basename(file)} ${((Date.now() - t) / 1000).toFixed(1)}s vol=${vol}dB ${used}`)
  } catch (e) {
    fail++
    console.log(`[${i + 1}/${jobs.length}] FAIL ${path.basename(file)}: ${e.message} | ${text}`)
  }
}
console.log(`DONE ok=${ok} fail=${fail}`)
