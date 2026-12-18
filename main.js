const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, shell } = require('electron')
const { execFile } = require('child_process')
const path = require('path')
const fs = require('fs')

if (!app.requestSingleInstanceLock()) app.quit()

const BASE_CHAR_H = 360
const cfgFile = () => path.join(app.getPath('userData'), 'config.json')
const DEFAULTS = {
  x: null,
  y: null,
  scale: 1.25,
  mode: 'portrait', // 'portrait' = 方案一正比全身猫耳立绘 | 'dynamic' = 120帧动态猫耳小人
  sound: true,
  volume: 0.75,
  alwaysOnTop: true,
  fixedPose: null,
  fixedAnim: null,
  idleChatter: false,
  followAntigravity: true,
}

let cfg = { ...DEFAULTS }
try { cfg = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(cfgFile(), 'utf8')) } } catch (e) { /* 首次启动 */ }
const saveCfg = () => { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg, null, 2)) } catch (e) { /* ignore */ } }

let win
let tray

const DYNAMIC_ANIMS = [
  { id: 'idle',    name: '待机呼吸眨眼' },
  { id: 'happy',   name: '开心跃动冒爱心' },
  { id: 'shocked', name: '被吓一跳' },
  { id: 'drag',    name: '悬空挣扎' },
  { id: 'code',    name: '认真敲代码' },
  { id: 'think',   name: '思考冒泡' },
  { id: 'sleep',   name: '乖乖打盹' },
  { id: 'jetpack', name: '喷气背包飞行' },
]

function calcWinSize(scale, mode) {
  const wa = screen.getPrimaryDisplay().workArea
  const charH = Math.min(wa.height - 170, Math.round(BASE_CHAR_H * scale))
  const charW = mode === 'dynamic' ? charH : Math.round(charH * 0.92)
  const w = Math.max(330, charW + 70)
  const h = Math.min(wa.height - 12, charH + 155)
  return { w, h, charH }
}

function loadPoses() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'poses.json'), 'utf8')) } catch (e) { return { poses: [], auto: {} } }
}

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data) }

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea
  const { w, h } = calcWinSize(cfg.scale, cfg.mode)
  const x = cfg.x ?? wa.x + wa.width - w - 16
  const y = cfg.y ?? wa.y + wa.height - h
  win = new BrowserWindow({
    width: w,
    height: h,
    x,
    y,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    alwaysOnTop: cfg.alwaysOnTop,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  })
  if (cfg.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver')
  win.setIgnoreMouseEvents(true, { forward: true })
  win.loadFile('index.html')
  win.webContents.on('did-finish-load', () => {
    send('config', cfg)
  })
}

function resizeKeepingBottom(newScale, newMode) {
  if (!win || win.isDestroyed()) return
  const oldBounds = win.getBounds()
  const { w, h } = calcWinSize(newScale, newMode)
  const centerX = oldBounds.x + oldBounds.width / 2
  const bottomY = oldBounds.y + oldBounds.height
  const wa = screen.getDisplayMatching(oldBounds).workArea
  const nx = Math.max(wa.x - 40, Math.min(wa.x + wa.width - w + 40, Math.round(centerX - w / 2)))
  const ny = Math.max(wa.y - 40, Math.min(wa.y + wa.height - h + 20, Math.round(bottomY - h)))
  win.setBounds({ x: nx, y: ny, width: w, height: h })
  cfg.x = nx
  cfg.y = ny
}

function setCfg(patch) {
  const sizeChanged = (patch.scale !== undefined && patch.scale !== cfg.scale) || (patch.mode !== undefined && patch.mode !== cfg.mode)
  const topChanged = patch.alwaysOnTop !== undefined && patch.alwaysOnTop !== cfg.alwaysOnTop
  Object.assign(cfg, patch)
  if (sizeChanged) resizeKeepingBottom(cfg.scale, cfg.mode)
  if (topChanged && win && !win.isDestroyed()) {
    win.setAlwaysOnTop(cfg.alwaysOnTop, cfg.alwaysOnTop ? 'screen-saver' : 'normal')
  }
  saveCfg()
  send('config', cfg)
  rebuildTray()
}

function loginArgs() {
  return app.isPackaged ? {} : { path: process.execPath, args: [path.resolve(__dirname)] }
}

function menuTemplate() {
  const autostart = app.getLoginItemSettings(loginArgs()).openAtLogin
  const actionSub = cfg.mode === 'dynamic'
    ? [
        { label: '自动（互动时切换）', type: 'radio', checked: !cfg.fixedAnim, click: () => setCfg({ fixedAnim: null }) },
        ...DYNAMIC_ANIMS.map(a => ({
          label: a.name, type: 'radio', checked: cfg.fixedAnim === a.id, click: () => setCfg({ fixedAnim: a.id }),
        })),
      ]
    : [
        { label: '自动（互动时切换）', type: 'radio', checked: !cfg.fixedPose, click: () => setCfg({ fixedPose: null }) },
        ...loadPoses().poses.map(p => ({
          label: p.name, type: 'radio', checked: cfg.fixedPose === p.id, click: () => setCfg({ fixedPose: p.id }),
        })),
      ]

  return [
    { label: '戳一下猫娘', click: () => send('poke') },
    { label: '摸摸头（撒娇互动）', click: () => send('pet') },
    {
      label: '外观形态', submenu: [
        { label: '正比全身立绘（带蓝粉猫耳）', type: 'radio', checked: cfg.mode === 'portrait', click: () => setCfg({ mode: 'portrait' }) },
        { label: '120帧动态猫耳小人', type: 'radio', checked: cfg.mode === 'dynamic', click: () => setCfg({ mode: 'dynamic' }) },
      ],
    },
    { label: '切换动作', submenu: actionSub },
    { type: 'separator' },
    {
      label: '体型大小', submenu: [0.8, 1.0, 1.25, 1.5, 1.8, 2.2].map(s => ({
        label: `${Math.round(s * 100)}%`, type: 'radio', checked: cfg.scale === s, click: () => setCfg({ scale: s }),
      })),
    },
    {
      label: '音量', submenu: [0.3, 0.5, 0.75, 1.0].map(v => ({
        label: `${Math.round(v * 100)}%`, type: 'radio', checked: cfg.volume === v, click: () => setCfg({ volume: v }),
      })),
    },
    { label: '语音开关', type: 'checkbox', checked: cfg.sound, click: m => setCfg({ sound: m.checked }) },
    { label: '窗口置顶（打游戏前可取消）', type: 'checkbox', checked: cfg.alwaysOnTop, click: m => setCfg({ alwaysOnTop: m.checked }) },
    { label: '偶尔自言自语', type: 'checkbox', checked: cfg.idleChatter, click: m => setCfg({ idleChatter: m.checked }) },
    { label: '跟着 Antigravity 开关', type: 'checkbox', checked: cfg.followAntigravity, click: m => setCfg({ followAntigravity: m.checked }) },
    { label: '开机自启', type: 'checkbox', checked: autostart, click: m => { app.setLoginItemSettings({ ...loginArgs(), openAtLogin: m.checked }); rebuildTray() } },
    { type: 'separator' },
    { label: '编辑台词 (lines.json)', click: () => shell.openPath(path.join(__dirname, 'lines.json')) },
    { label: '重新加载台词', click: () => send('reload-lines') },
    {
      label: '回到右下角', click: () => {
        const wa = screen.getPrimaryDisplay().workArea
        const { w, h } = calcWinSize(cfg.scale, cfg.mode)
        const nx = wa.x + wa.width - w - 16
        const ny = wa.y + wa.height - h
        win.setPosition(nx, ny)
        setCfg({ x: null, y: null })
      },
    },
    { type: 'separator' },
    {
      label: '退出（打游戏前点我）', click: () => {
        send('bye')
        setTimeout(() => app.quit(), 1400)
      },
    },
  ]
}

function rebuildTray() {
  if (!tray) return
  tray.setContextMenu(Menu.buildFromTemplate(menuTemplate()))
}

function createTray() {
  const bustPath = path.join(__dirname, 'assets', 'poses', 'pose_bust.png')
  const img = fs.existsSync(bustPath)
    ? nativeImage.createFromPath(bustPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty()
  tray = new Tray(img)
  tray.setToolTip('Gemini 猫娘 · 独立桌宠')
  tray.on('click', () => { win.show(); send('poke') })
  rebuildTray()
}

ipcMain.on('set-ignore', (e, ignore) => {
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(ignore, { forward: true })
})
ipcMain.handle('get-pos', () => win.getPosition())
ipcMain.on('move-to', (e, [x, y]) => win.setPosition(Math.round(x), Math.round(y)))
ipcMain.on('move-end', () => { const [x, y] = win.getPosition(); cfg.x = x; cfg.y = y; saveCfg() })
ipcMain.on('menu', () => Menu.buildFromTemplate(menuTemplate()).popup({ window: win }))

// 角色图的不透明区域（降采样成 1/4 网格），用来判断鼠标是否点在猫娘身上
ipcMain.handle('mask', (e, poseId) => {
  const id = String(poseId || '').replace(/[^\w-]/g, '')
  let file = path.join(__dirname, 'assets', 'poses', id + '.png')
  if (!id || !fs.existsSync(file)) file = path.join(__dirname, 'assets', 'poses', 'pose_standing.png')
  const img = nativeImage.createFromPath(file)
  const { width, height } = img.getSize()
  const bmp = img.toBitmap()
  const step = 4
  const w = Math.ceil(width / step), h = Math.ceil(height / step)
  const data = new Array(w * h).fill(0)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((y * step) * width + x * step) * 4 + 3
      data[y * w + x] = bmp[i] > 28 ? 1 : 0
    }
  }
  return { w, h, data }
})

ipcMain.handle('poses', () => loadPoses())
ipcMain.handle('lines', () => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'lines.json'), 'utf8')) } catch (e) { return [{ text: '喵？台词文件找不到了...', weight: 1 }] }
})

// ---------- 跟着 Antigravity 对话开关 ----------
const STALE_MS = 2 * 3600e3
const sessDir = () => path.join(app.getPath('userData'), 'sessions')
let hadSession = false
let emptyChecks = 0
let leaving = false

function liveSessions() {
  let files = []
  try { files = fs.readdirSync(sessDir()).filter(f => f.endsWith('.json')) } catch (e) { return 0 }
  let n = 0
  for (const f of files) {
    const p = path.join(sessDir(), f)
    try {
      const info = JSON.parse(fs.readFileSync(p, 'utf8'))
      const last = Math.max(fs.statSync(p).mtimeMs, Number(info.t) || 0)
      if (Date.now() - last > STALE_MS) fs.rmSync(p, { force: true })
      else n++
    } catch (e) { /* 文件正被写 */ }
  }
  return n
}

function isAntigravityRunning(cb) {
  execFile('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH'], { windowsHide: true, timeout: 3000 }, (err, stdout) => {
    if (err) { cb(true); return }
    cb(/Antigravity\.exe/i.test(stdout || ''))
  })
}

function checkAntigravity() {
  if (leaving || process.env.NEKO_SELFTEST) return
  const n = liveSessions()
  if (n > 0) hadSession = true
  if (!cfg.followAntigravity || !hadSession) return
  isAntigravityRunning(running => {
    if (leaving) return
    if (running && n > 0) { emptyChecks = 0; return }
    if (++emptyChecks < 2) return
    leaving = true
    try { fs.rmSync(sessDir(), { recursive: true, force: true }) } catch (e) { /* ignore */ }
    send('bye')
    setTimeout(() => app.quit(), 2200)
  })
}

app.whenReady().then(() => {
  try { fs.writeFileSync(path.join(app.getPath('userData'), 'pid'), String(process.pid)) } catch (e) { /* ignore */ }
  setInterval(checkAntigravity, 6000)
  createWindow()
  createTray()
})

app.on('second-instance', () => { if (win) { win.show(); send('poke') } })
app.on('before-quit', () => {
  try {
    const p = path.join(app.getPath('userData'), 'pid')
    if (fs.readFileSync(p, 'utf8') === String(process.pid)) fs.rmSync(p)
  } catch (e) { /* ignore */ }
})
app.on('window-all-closed', () => app.quit())

// 自检截图模式：NEKO_SELFTEST=1 时依次截取「正比猫耳站姿 / 戳一下 / 120帧动态小人」
if (process.env.NEKO_SELFTEST) {
  app.whenReady().then(async () => {
    const dir = path.join(__dirname, 'selftest')
    fs.mkdirSync(dir, { recursive: true })
    const wait = ms => new Promise(r => setTimeout(r, ms))
    const shot = async name => fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG())
    await wait(1400); await shot('v2-1-portrait-idle')
    send('poke'); await wait(800); await shot('v2-2-portrait-poke')
    setCfg({ mode: 'dynamic' }); await wait(1200); await shot('v2-3-dynamic-idle')
    app.quit()
  })
}
