// 使用 Electron 离屏浏览器 Canvas 给方案一正比立绘在头发后层精准合成同画风猫耳
const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('fs')
const path = require('path')

const DYN = path.join(__dirname, '..', 'assets', 'dynamic')
const OUT = path.join(__dirname, '..', 'assets', 'poses')

// 每张图的猫耳坐标（按原图宽高归一化比例，画在原图底层，顶部适当留白防止猫耳顶出）
const TASKS = [
  {
    src: 'standing.png',
    dst: 'pose_standing.png',
    padTopRatio: 0.04,
    maxHeight: 960,
    // ear_R 朝左上（画面左侧），ear_L 朝右上（画面右侧）
    leftEar:  { cx: 0.435, cy: 0.070, w: 0.145, rot: -10 },
    rightEar: { cx: 0.595, cy: 0.068, w: 0.145, rot: 14 },
  },
  {
    src: 'bust.png',
    dst: 'pose_bust.png',
    padTopRatio: 0.06,
    maxHeight: 820,
    leftEar:  { cx: 0.340, cy: 0.145, w: 0.255, rot: -12 },
    rightEar: { cx: 0.675, cy: 0.150, w: 0.255, rot: 14 },
  },
  {
    src: 'shocked.png',
    dst: 'pose_shocked.png',
    padTopRatio: 0.06,
    maxHeight: 820,
    leftEar:  { cx: 0.350, cy: 0.155, w: 0.235, rot: -16 },
    rightEar: { cx: 0.670, cy: 0.155, w: 0.235, rot: 16 },
  },
  {
    src: 'relieved.png',
    dst: 'pose_relieved.png',
    padTopRatio: 0.0,
    maxHeight: 820,
    // relieved.png 原图已自带猫耳，只做统一高清缩放
    noEars: true,
  },
]

const HTML = `<!doctype html><html><body><script>
const { ipcRenderer } = require('electron')
function loadImg(src) {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = rej
    img.src = 'file:///' + src.replace(/\\\\/g, '/')
  })
}
// 去掉 ear_L/ear_R 底部纯色矩形锚点（只保留上面 82% 的猫耳主体）
function cropEar(img) {
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = Math.round(img.height * 0.82)
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0)
  return c
}
ipcRenderer.on('run', async (e, { dynDir, tasks }) => {
  const earR = cropEar(await loadImg(dynDir + '/ear_R.png'))
  const earL = cropEar(await loadImg(dynDir + '/ear_L.png'))
  const results = []
  for (const t of tasks) {
    const base = await loadImg(dynDir + '/' + t.src)
    const padTop = Math.round(base.height * (t.padTopRatio || 0))
    const fullW = base.width
    const fullH = base.height + padTop

    const c = document.createElement('canvas')
    c.width = fullW
    c.height = fullH
    const ctx = c.getContext('2d')

    if (!t.noEars) {
      const drawEar = (earImg, spec) => {
        const ew = Math.round(fullW * spec.w)
        const eh = Math.round(ew * (earImg.height / earImg.width))
        const cx = fullW * spec.cx
        const cy = padTop + base.height * spec.cy
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate((spec.rot || 0) * Math.PI / 180)
        ctx.drawImage(earImg, -ew / 2, -eh / 2, ew, eh)
        ctx.restore()
      }
      drawEar(earR, t.leftEar)
      drawEar(earL, t.rightEar)
    }

    // 原画叠在上层，让猫耳自然从蓝粉发后方探出
    ctx.drawImage(base, 0, padTop)

    // 缩放到目标高清高度
    const scale = Math.min(1, t.maxHeight / fullH)
    const outW = Math.round(fullW * scale)
    const outH = Math.round(fullH * scale)
    const outC = document.createElement('canvas')
    outC.width = outW
    outC.height = outH
    const octx = outC.getContext('2d')
    octx.imageSmoothingEnabled = true
    octx.imageSmoothingQuality = 'high'
    octx.drawImage(c, 0, 0, outW, outH)

    results.push({ dst: t.dst, dataUrl: outC.toDataURL('image/png'), w: outW, h: outH })
  }
  ipcRenderer.send('done', results)
})
</script></body></html>`

app.whenReady().then(() => {
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 800,
    webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false },
  })
  ipcMain.once('done', (e, results) => {
    fs.mkdirSync(OUT, { recursive: true })
    for (const r of results) {
      const b64 = r.dataUrl.replace(/^data:image\/png;base64,/, '')
      fs.writeFileSync(path.join(OUT, r.dst), Buffer.from(b64, 'base64'))
      console.log(`OK: ${r.dst} (${r.w}x${r.h})`)
    }
    app.quit()
  })
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML))
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('run', { dynDir: DYN, tasks: TASKS })
  })
})
