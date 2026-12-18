// 使用 Electron 内置 nativeImage 直接完成纯白背景 flood-fill 抠图 + 去白边 + 生成托盘图标
const { app, nativeImage } = require('electron')
const fs = require('fs')
const path = require('path')

const BRAIN = 'C:/Users/CYS/.gemini/antigravity/brain/947d0a5e-e20b-4c65-8716-f5f804522abe'
const OUT_DIR = path.join(__dirname, '..', 'assets', 'poses')

const JOBS = [
  ['gemini_base_greet_1797563849192.jpg', 'pose_greet.png'],
  ['gemini_pose_hmph_1797563909773.jpg', 'pose_hmph.png'],
  ['gemini_pose_giggle_1797563971724.jpg', 'pose_giggle.png'],
  ['gemini_pose_heart_1797563911060.jpg', 'pose_heart.png'],
  ['gemini_pose_shy_1797563914365.jpg', 'pose_shy.png'],
  ['gemini_pose_surprised_1797563966059.jpg', 'pose_surprised.png'],
  ['gemini_pose_peace_1797563969359.jpg', 'pose_peace.png'],
  ['gemini_pose_clap_1797563969568.jpg', 'pose_clap.png'],
  ['gemini_pose_wave_bye_1797563967616.jpg', 'pose_wave_bye.png'],
]

function isBg(r, g, b) {
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  return r >= 232 && g >= 232 && b >= 232 && (mx - mn) <= 18
}

function cutoutOne(srcPath, dstPath) {
  let img = nativeImage.createFromPath(srcPath)
  const orig = img.getSize()
  // 先缩放到高度 900 左右，既高清又抠得飞快
  if (orig.height > 920) {
    img = img.resize({ height: 920, quality: 'best' })
  }
  const { width: w, height: h } = img.getSize()
  const bmp = Buffer.from(img.toBitmap()) // BGRA

  const visited = new Uint8Array(w * h)
  const bg = new Uint8Array(w * h)
  const qx = new Int32Array(w * h)
  const qy = new Int32Array(w * h)
  let head = 0, tail = 0

  function pushIfBg(x, y) {
    const idx = y * w + x
    if (visited[idx]) return
    const p = idx * 4
    const b = bmp[p], g = bmp[p + 1], r = bmp[p + 2]
    if (isBg(r, g, b)) {
      visited[idx] = 1
      bg[idx] = 1
      qx[tail] = x
      qy[tail] = y
      tail++
    }
  }

  for (let x = 0; x < w; x++) { pushIfBg(x, 0); pushIfBg(x, h - 1) }
  for (let y = 0; y < h; y++) { pushIfBg(0, y); pushIfBg(w - 1, y) }

  while (head < tail) {
    const cx = qx[head], cy = qy[head]
    head++
    if (cx > 0) pushIfBg(cx - 1, cy)
    if (cx + 1 < w) pushIfBg(cx + 1, cy)
    if (cy > 0) pushIfBg(cx, cy - 1)
    if (cy + 1 < h) pushIfBg(cx, cy + 1)
  }

  // 把外部背景置全透明
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) {
      const p = i * 4
      bmp[p] = 0; bmp[p + 1] = 0; bmp[p + 2] = 0; bmp[p + 3] = 0
    }
  }

  // 两轮柔和去白边（仅处理紧邻透明背景的高亮低饱和像素）
  for (let pass = 0; pass < 2; pass++) {
    const updates = []
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x
        const p = idx * 4
        const a = bmp[p + 3]
        if (a === 0) continue
        if (
          bmp[(idx - 1) * 4 + 3] === 0 ||
          bmp[(idx + 1) * 4 + 3] === 0 ||
          bmp[(idx - w) * 4 + 3] === 0 ||
          bmp[(idx + w) * 4 + 3] === 0
        ) {
          const b = bmp[p], g = bmp[p + 1], r = bmp[p + 2]
          const lum = (r + g + b) / 3
          const sat = Math.max(r, g, b) - Math.min(r, g, b)
          if (lum >= 210 && sat <= 26) {
            const na = Math.max(0, Math.min(255, Math.round((240 - lum) / 30 * 255)))
            updates.push([p, Math.min(a, na)])
          }
        }
      }
    }
    for (const [p, na] of updates) {
      if (na === 0) { bmp[p] = 0; bmp[p + 1] = 0; bmp[p + 2] = 0; bmp[p + 3] = 0 }
      else {
        // 预乘 alpha 还原避免边缘泛白
        bmp[p + 3] = na
      }
    }
  }

  // 找非透明区域边界框
  let minX = w, minY = h, maxX = 0, maxY = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (bmp[(y * w + x) * 4 + 3] > 10) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  const pad = 10
  minX = Math.max(0, minX - pad)
  minY = Math.max(0, minY - pad)
  maxX = Math.min(w - 1, maxX + pad)
  maxY = Math.min(h - 1, maxY + pad)

  const cw = maxX - minX + 1
  const ch = maxY - minY + 1
  const outBmp = Buffer.alloc(cw * ch * 4)
  for (let y = 0; y < ch; y++) {
    const srcOff = ((minY + y) * w + minX) * 4
    const dstOff = y * cw * 4
    bmp.copy(outBmp, dstOff, srcOff, srcOff + cw * 4)
  }

  const outImg = nativeImage.createFromBitmap(outBmp, { width: cw, height: ch })
  fs.mkdirSync(path.dirname(dstPath), { recursive: true })
  fs.writeFileSync(dstPath, outImg.toPNG())
  console.log(`OK: ${path.basename(dstPath)} (${cw}x${ch})`)
  return outImg
}

app.whenReady().then(() => {
  let greetImg = null
  for (const [src, dst] of JOBS) {
    const fullSrc = path.join(BRAIN, src)
    if (!fs.existsSync(fullSrc)) {
      console.error('MISSING:', fullSrc)
      continue
    }
    const res = cutoutOne(fullSrc, path.join(OUT_DIR, dst))
    if (dst === 'pose_greet.png') greetImg = res
  }
  // 从定妆图裁出头部做托盘图标
  if (greetImg) {
    const { width, height } = greetImg.getSize()
    const size = Math.min(width, Math.round(height * 0.42))
    const x = Math.max(0, Math.round((width - size) / 2))
    const icon = greetImg.crop({ x, y: 0, width: size, height: size }).resize({ width: 64, height: 64, quality: 'best' })
    fs.writeFileSync(path.join(__dirname, '..', 'assets', 'tray.png'), icon.toPNG())
    console.log('OK: tray.png (64x64)')
  }
  app.quit()
})
