// 使用微软 Edge 神经语音，按情绪微调音调与语速，模拟活泼傲娇的猫娘原声风格
//   node scripts/voices.js          只补缺失的音频
//   node scripts/voices.js --force  全部重新生成
const fs = require('fs')
const path = require('path')

// 优先从本目录加载 msedge-tts，如果还没装就先借用 xiaoke-cc 里的
let MsEdgeTTS, OUTPUT_FORMAT
try {
  ;({ MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts'))
} catch (e) {
  ;({ MsEdgeTTS, OUTPUT_FORMAT } = require('C:/Users/CYS/xiaoke-cc/node_modules/msedge-tts'))
}

// 俏皮软萌少女声线（zh-CN-XiaoyiNeural），通过不同情绪的 pitch/rate 模拟冬冰视频里的活人感猫娘配音
const VOICE = process.env.NEKO_VOICE || 'zh-CN-XiaoyiNeural'

const MOOD_PROSODY = {
  tsundere:  { rate: '+11%', pitch: '+14Hz' },
  cute:      { rate: '+3%',  pitch: '+18Hz' },
  excited:   { rate: '+13%', pitch: '+16Hz' },
  shy:       { rate: '-2%',  pitch: '+12Hz' },
  surprised: { rate: '+14%', pitch: '+20Hz' },
  normal:    { rate: '+8%',  pitch: '+14Hz' },
}

const root = path.join(__dirname, '..')
const outDir = path.join(root, 'assets', 'voice')
const linesFile = path.join(root, 'lines.json')
const force = process.argv.includes('--force')

const EXTRA = [
  ['hello',  '哈基米上线啦喵！点我或者双击摸摸头都可以哦～', 'excited'],
  ['bye',    '拜拜喵～打完游戏记得再叫我出来玩！', 'cute'],
  ['reload', '新台词加载好啦喵～', 'normal'],
]

function clean(text) {
  return text
    .replace(/Gemini/gi, '杰米尼')
    .replace(/Claude/gi, '克劳德')
    .replace(/token/gi, '偷肯')
    .replace(/PDF/gi, 'P D F')
    .replace(/AI/g, 'A I')
    .trim()
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function synth(text, dest, mood = 'normal') {
  const { rate, pitch } = MOOD_PROSODY[mood] || MOOD_PROSODY.normal
  const tmp = dest + '.part'
  for (let attempt = 1; attempt <= 3; attempt++) {
    const tts = new MsEdgeTTS()
    try {
      await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
      const { audioStream } = tts.toStream(text, { rate, pitch })
      await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(tmp)
        audioStream.on('error', reject)
        out.on('error', reject)
        out.on('finish', resolve)
        audioStream.pipe(out)
      })
      tts.close()
      if (fs.statSync(tmp).size < 1000) throw new Error('空音频')
      fs.renameSync(tmp, dest)
      return true
    } catch (e) {
      tts.close()
      try { fs.rmSync(tmp, { force: true }) } catch (err) { /* ignore */ }
      if (attempt === 3) { console.warn(`  ✗ ${path.basename(dest)}: ${e.message}`); return false }
      await sleep(800 * attempt)
    }
  }
}

;(async () => {
  fs.mkdirSync(outDir, { recursive: true })
  const lines = JSON.parse(fs.readFileSync(linesFile, 'utf8'))
  const jobs = []
  for (const l of lines) {
    if (l.voice) jobs.push([clean(l.text), l.voice, l.mood || 'normal'])
  }
  for (const [name, text, mood] of EXTRA) {
    jobs.push([clean(text), `voice/${name}.mp3`, mood])
  }

  let made = 0, failed = 0
  for (const [text, file, mood] of jobs) {
    const dest = path.join(root, 'assets', file)
    if (!force && fs.existsSync(dest) && fs.statSync(dest).size > 1000) continue
    const ok = await synth(text, dest, mood)
    if (ok) { made++; console.log('  ✓', file, `[${mood}]`, '←', text) } else failed++
    await sleep(100)
  }
  console.log(`完成：新生成 ${made} 条，失败 ${failed} 条，共 ${jobs.length} 条。`)
  if (failed) process.exitCode = 1
})()
