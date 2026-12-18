// 使用本机 GPT-SoVITS v4 API 批量克隆语音（含自动重试、音量质检与语速异常检测）
// 使用前请先启动 GPT-SoVITS api_v2.py（默认 127.0.0.1:9880）
import fs from 'fs'
import path from 'path'
import http from 'http'
import { execFileSync, spawnSync } from 'child_process'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const VOICE_DIR = path.join(ROOT, 'assets', 'voice')

// 按本机实际路径修改以下四项
const GSV_DIR = process.env.GSV_DIR || 'D:/GPT-SoVITS-v4-20250529-nvidia50'
const FFMPEG = path.join(GSV_DIR, 'ffmpeg.exe')
const FFPROBE = path.join(GSV_DIR, 'ffprobe.exe')
const REF = process.env.REF_WAV || path.join(GSV_DIR, 'ref_dongbing_gemini.wav')
const PROMPT = process.env.REF_PROMPT || '话说这游戏，怎么一会火山吃鸡，一会骑老妈自行车啊。'

// 中文参考音频下，纯英文或易读偏缩写做兜底替换（只改送去合成的文本，不改气泡显示）
const OVERRIDE = {
  'PDF': 'P D F',
  'Claude': '克劳德',
  'token': '偷肯',
}

const EXTRA = [
  ['voice/hello.mp3', '哈基米上线啦喵！点我或者双击摸摸头都可以哦～'],
  ['voice/bye.mp3', '拜拜喵～打完游戏记得再叫我出来玩！'],
  ['voice/reload.mp3', '新台词加载好啦喵～'],
]

function clean(text) {
  let s = text.replace(/[↓↑]/g, '').replace(/QAQ/g, '……').replace(/A\//g, 'A 社').trim()
  for (const [k, v] of Object.entries(OVERRIDE)) {
    s = s.replaceAll(k, v)
  }
  return s
}

function synthOnce(text, lang) {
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

async function synth(text, lang) {
  let lastErr
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return await synthOnce(text, lang) } catch (e) { lastErr = e }
  }
  throw lastErr
}

function inspectAudio(file) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = (r.stderr || '').match(/mean_volume: ([-\d.]+) dB/)
  const meanVol = m ? Number(m[1]) : -99
  const p = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file], { encoding: 'utf8' })
  const dur = Number((p.stdout || '').trim()) || 0
  return { meanVol, dur }
}

async function make(text, mp3) {
  const lang = /[一-鿿]/.test(text) || /^[\d\s.]+$/.test(text) ? 'zh' : 'en'
  const wav = path.join(VOICE_DIR, '_tmp.wav')
  const buf = await synth(text, lang)
  fs.writeFileSync(wav, buf)
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '64k', '-ac', '1', mp3])
  fs.rmSync(wav, { force: true })
  return inspectAudio(mp3)
}

const lines = JSON.parse(fs.readFileSync(path.join(ROOT, 'lines.json'), 'utf8'))
const jobs = []
const seen = new Set()
for (const l of lines) if (l.voice && !seen.has(l.voice)) { seen.add(l.voice); jobs.push([l.voice, clean(l.text)]) }
for (const [f, t] of EXTRA) jobs.push([f, clean(t)])

fs.mkdirSync(VOICE_DIR, { recursive: true })
console.log('total jobs:', jobs.length)
let ok = 0, fail = 0
const suspicious = []
for (let i = 0; i < jobs.length; i++) {
  const [file, text] = jobs[i]
  const mp3 = path.join(ROOT, 'assets', file)
  const t = Date.now()
  try {
    const { meanVol, dur } = await make(text, mp3)
    if (meanVol < -30) throw new Error(`静音废音 mean=${meanVol}dB`)
    const charCount = text.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '').length
    const cps = dur > 0 ? charCount / dur : 0
    const flag = (cps < 2.5 || cps > 11) ? ` [可疑语速 ${cps.toFixed(1)}字/s]` : ''
    if (flag) suspicious.push({ file: path.basename(file), dur, cps: Number(cps.toFixed(1)), text })
    ok++
    console.log(`[${i + 1}/${jobs.length}] ok ${path.basename(file)} ${((Date.now() - t) / 1000).toFixed(1)}s dur=${dur.toFixed(2)}s vol=${meanVol}dB${flag} | ${text}`)
  } catch (e) {
    fail++
    console.log(`[${i + 1}/${jobs.length}] FAIL ${path.basename(file)}: ${e.message} | ${text}`)
  }
}
console.log(`DONE ok=${ok} fail=${fail}`)
if (suspicious.length) console.log('SUSPICIOUS:', JSON.stringify(suspicious, null, 2))
