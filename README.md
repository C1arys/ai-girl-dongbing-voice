# ai娘流行声线--冬冰版（Gemini 猫娘独立桌宠 + GPT-SoVITS v4 声音克隆方案）

基于 [xiaoke-cc](https://github.com/Hatk3451/xiaoke-cc) 的独立桌面宠架构改造，专门针对 **Gemini 猫娘** 做了以下两件事：
1. **脱离应用独立悬浮**：用 Electron 透明窗口常驻 Windows 桌面右下角，支持透明区域鼠标点穿、大体型缩放（80%～220%）以及通过 Antigravity `hooks.json` 实现**跟随对话自动拉起与下班**。
2. **GPT-SoVITS v4 零样本声音克隆**：放弃微软 Edge-TTS 等通用合成音色，直接从 B 站 UP 主 **冬冰** 的《AI中转站公寓》视频中提取 Gemini 猫娘原声，在本机用 GPT-SoVITS v4 批量克隆了 33 条带梗语音（已附带在 `assets/voice/` 中）。

---

## 一、仓库里有什么

### 1. Gemini 猫娘（独立桌面宠 + 33 条克隆语音）
- **桌宠主体**：`main.js`、`index.html`、`preload.js`、`poses.json`、`启动Gemini猫娘.vbs`
- **Antigravity 对话跟随钩子**：`hook.js`（配合 `~/.gemini/config/hooks.json` 的 `SessionStart` / `PreInvocation` 使用）
- **台词与克隆语音（33 条）**：`lines.json` 与 `assets/voice/*.mp3`

### 2. Claude 大小姐 / 小克（72 条克隆语音 + 合成脚本）
- **台词与克隆语音（72 条）**：`claude-xiaoke/lines.json` 与 `claude-xiaoke/voice/*.mp3`
- **批量克隆脚本**：`claude-xiaoke/batch_claude_xiaoke.mjs`（对应参考片段来自《小克你最好了》`BV1gMxz6hED3` 中 Claude 原声：「在走廊你的万圣节故事已经写完了，回去睡觉吧。」）

### 3. 通用声音克隆与素材工具脚本
- `scripts/extract_bili_ref.ps1`：拉取 B 站视频最低码率画面（看内嵌字幕）+ 最高码率音频（转 32kHz 单声道 WAV）
- `scripts/batch_gpt_sovits.mjs`：调用本机 GPT-SoVITS v4 API 批量合成、转 64k 单声道 MP3、做音量和语速质检

> 注：第三方画师立绘与原视频切出的参考音频 `ref.wav` 不在本仓库再分发。立绘素材可从 [DesktopGeminiGirl](https://github.com/LYW199911/DesktopGeminiGirl) 等开源项目获取，参考音频可用 `scripts/extract_bili_ref.ps1` 自行提取。

---

## 二、如何复制冬冰视频原声（完整流程与踩坑总结）

### 第 1 步：选对参考音频（决定 90% 的还原度）

1. **拉取音视频流**  
   运行 `scripts/extract_bili_ref.ps1`（需要带 `User-Agent` 和 `Referer: https://www.bilibili.com/` 请求头），取 `dash.audio` 最高码率音频和 `dash.video` 最低码率视频（360p 足够读内嵌字幕）。
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\extract_bili_ref.ps1 -Bvid BV11EUKzNEyX
   ```
2. **定位日常说话片段，避开情绪过激和强 BGM**  
   - 踩坑经验：千万不要选角色念咒、大喊、大笑或 BGM 盖过人声的片段（例如《小克你最好了》里念咒那段声音偏紧，克隆出来不够日常）。
   - 推荐选**语速正常、情绪中性偏活泼、背景音乐极轻、只有单人说话**的 `4–6 秒` 片段。本仓库语音使用的参考段来自《你不是外国AI吗？》（`BV11EUKzNEyX`）`115.02s – 120.02s`：
     > 「话说这游戏，怎么一会火山吃鸡，一会骑老妈自行车啊。」
3. **用 `silencedetect` 找静音边界并裁剪**  
   ```powershell
   ffmpeg -ss 110 -to 123 -i full32k.wav -af "silencedetect=noise=-20dB:d=0.1" -f null -
   ffmpeg -ss 115.02 -to 120.02 -i full32k.wav -ac 1 -ar 32000 -c:a pcm_s16le ref_dongbing_gemini.wav
   ```
   **注意**：`prompt_text` 必须逐字等于参考音频里实际说出的话（包括标点），一字之差都会影响音色。

### 第 2 步：启动本机 GPT-SoVITS v4 API

1. 确认 `GPT_SoVITS/configs/tts_infer.yaml` 顶部有 `version: v4`，且 `custom` 段指向 `s1v3.ckpt` 和 `gsv-v4-pretrained/s2Gv4.pth`。
2. 必须在整合包根目录启动，且把整合包根目录加入 `PATH`（确保找得到自带的 `ffmpeg.exe`）：
   ```cmd
   cd /d D:\GPT-SoVITS-v4-20250529-nvidia50
   set PATH=D:\GPT-SoVITS-v4-20250529-nvidia50;D:\GPT-SoVITS-v4-20250529-nvidia50\runtime;%PATH%
   set PYTHONIOENCODING=utf-8
   set PYTHONUTF8=1
   runtime\python.exe api_v2.py -a 127.0.0.1 -p 9880 -c GPT_SoVITS/configs/tts_infer.yaml
   ```
3. 轮询 `GET http://127.0.0.1:9880/docs` 返回 `200` 即表示模型加载完成（不要拿空参数 `/tts` 探测）。

### 第 3 步：批量合成与质检避坑

运行：
```powershell
node .\scripts\batch_gpt_sovits.mjs
```

几个实测踩出来的关键坑：
- **英文单词/缩写处理**：在中文参考音频下，纯英文短句（如 `Thinking...`）容易合成出 `0.2s` 左右的静音废音，某些英文词（如 `Claude`）也容易读偏。做法是**只改送去合成的文本，不改前端气泡显示文字**（例如 `Claude` → `克劳德`、`token` → `偷肯`、`PDF` → `P D F`）。
- **自动音量与语速质检**：每条生成转成 `64k` 单声道 MP3 后，用 `ffmpeg -af volumedetect` 检查 `mean_volume`（低于 `-30 dB` 判为静音废音），并用 `ffprobe` 检查字数/时长比（`< 2.5` 或 `> 11` 字/秒列为可疑并人工复听）。
- **跑完记得关掉服务释放显卡**：
  ```powershell
  Get-Process python | Where-Object { $_.Path -like 'D:\GPT-SoVITS*' } | Stop-Process -Force
  ```

---

## 三、跟随 Antigravity 对话自动开关

在全局 `~/.gemini/config/hooks.json` 加入以下配置（注意把路径改成你自己的目录）：

```json
{
  "gemini-neko": {
    "SessionStart": [
      { "type": "command", "command": "node \"D:/反重力项目组/gemini-neko/hook.js\" start", "timeout": 10 }
    ],
    "PreInvocation": [
      { "type": "command", "command": "node \"D:/反重力项目组/gemini-neko/hook.js\" ping", "timeout": 10 }
    ]
  }
}
```

- 开新对话或发消息时自动拉起桌面猫娘；关掉 Antigravity 后自动说拜拜退出。
- 手动双击 `启动Gemini猫娘.vbs` 独立打开时不会自动退出。

---

## 四、致谢

- 桌宠架构与 Hook 机制参考自 [Hatk3451/xiaoke-cc](https://github.com/Hatk3451/xiaoke-cc)
- 角色语音素材来源：B 站 UP 主 **冬冰**（UID `44748304`）《AI中转站公寓》系列
- 声音克隆引擎：[RVC-Boss/GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS)
