// Antigravity hook：让 Gemini 猫娘跟着 Antigravity 对话一起开关。
//   node hook.js start —— SessionStart：登记会话，猫娘没在跑就把她叫起来
//   node hook.js ping  —— PreInvocation：刷新活跃时间（兜底拉起猫娘）
// 任何错误都静默输出 {} 并退出，绝不影响 Antigravity 对话。
const fs = require('fs')
const path = require('path')
const os = require('os')
const { spawn } = require('child_process')

const dataDir = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'gemini-neko')
const sessDir = path.join(dataDir, 'sessions')
const pidFile = path.join(dataDir, 'pid')

function readStdin() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}') } catch (e) { return {} }
}

function alive() {
  try {
    const pid = Number(fs.readFileSync(pidFile, 'utf8'))
    if (!pid) return false
    process.kill(pid, 0)
    return true
  } catch (e) {
    return false
  }
}

function findElectron() {
  const local = path.join(__dirname, 'node_modules', 'electron', 'dist', 'electron.exe')
  if (fs.existsSync(local)) return local
  return path.join(os.homedir(), 'xiaoke-cc', 'node_modules', 'electron', 'dist', 'electron.exe')
}

function launch() {
  const exe = findElectron()
  if (!fs.existsSync(exe)) return
  const child = spawn(exe, [__dirname], { detached: true, stdio: 'ignore', windowsHide: false })
  child.unref()
}

try {
  const input = readStdin()
  const rawId = input.conversationId || input.sessionId || input.session_id || 'default'
  const id = String(rawId).replace(/[^\w-]/g, '') || 'default'
  fs.mkdirSync(sessDir, { recursive: true })
  fs.writeFileSync(path.join(sessDir, id + '.json'), JSON.stringify({ t: Date.now() }))
  if (!alive()) launch()
} catch (e) { /* 静默 */ }

process.stdout.write('{}\n')
process.exit(0)
