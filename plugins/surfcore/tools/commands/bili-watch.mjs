// 让 agent 真"看"视频：取直链 → 下载 → ffmpeg 抽帧 → 每格烧上 mm:ss → 拼成一张九宫格 → 输出图片路径
//
// 用法: node bili-watch.mjs <BV号> [列x行，默认 3x3] [outDir] [--keep-mp4] [--uniform] [--no-stamp]
//   例: node bili-watch.mjs BV1iLYm6VET3            → 3x3 九宫格，原片默认清理
//       node bili-watch.mjs BV1iLYm6VET3 4x4        → 16 格，看得更细
//       node bili-watch.mjs BV... --keep-mp4         → 保留原片，方便换参数重抽
//       node bili-watch.mjs BV... --no-stamp         → 不烧时间戳（默认烧）
//
// 2026-12-04（主人要的 A + D）：
//   每格左上角烧 `mm:ss` —— 九宫格从"九张随意截图"变成"一张带时间轴的分镜表"，
//   模型看图时不用自己数格子猜第几张是第几秒。同时落一份 <九宫格>.manifest.json，
//   记下每格对应的秒数（cells）、取帧方式、画质、可复现信息；debrief 的 ⑦/⑧ 会读它。
//
// 依赖：ffmpeg（查找顺序见 lib/ffmpeg.mjs：$FFMPEG → PATH → bin/ → ~/.dsh/surfcore/bili/bin → 本机剪映）
import { accountBili, biliState, biliStateDir } from '../lib/state-paths.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { requireFfmpeg } from '../lib/ffmpeg.mjs'
import { bandCrop, detectContentBox } from '../lib/video-box.mjs'
import { appendWatch } from '../lib/watch-history.mjs'
import { formatShotsStats, pruneShots, shotsPath } from '../lib/shots-cache.mjs'

let FFMPEG
try { FFMPEG = requireFfmpeg() } catch (e) { console.error(String(e.message)); process.exit(2) }
const argv = process.argv.slice(2)
const positional = argv.filter((arg) => !arg.startsWith('--'))
const keepMp4 = argv.includes('--keep-mp4') || process.env.SURFCORE_KEEP_MP4 === '1'
const bvid = positional[0]
const grid = (positional[1] ?? '3x3').toLowerCase()
const outDir = positional[2] ?? shotsPath('video')
const isDefaultOutDir = path.resolve(outDir) === path.resolve(shotsPath('video'))
if (!bvid) { console.error('用法: node bili-watch.mjs <BV号> [列x行] [outDir] [--keep-mp4] [--uniform]'); process.exit(2) }
const [cols, rows] = grid.split('x').map(Number)
if (!cols || !rows) { console.error('格子格式应是 3x3 这样'); process.exit(2) }
const N = cols * rows

// ── 时间戳烧进帧（2026-12-04，主人定的 A 项）────────────────────────────────
// 为什么：九宫格原本是「9 张随意截图」，模型得自己数格子才知道哪格是第几秒。
// 每格右上角烧上 mm:ss 之后，同一张图就是一张**带时间轴的分镜表**，对得上字幕/弹幕时间点。
// 为什么是右上角（2026-12-05 改）：B 站自己的「bilibili」水印默认压左上角，时间戳烧在
// 左上角会跟它叠在一起——半透明水印从数字后面透出来，既脏又难认，实测 dsf 把 00:13 读成
// 00:12 就是被水印糊的。挪到右上角 + 底色加深到 0.85 之后干净了。
// drawtext 在 Windows 下的转义（实测出来的，别改）：值要用单引号包住，冒号写成 \:
//   fontfile='C\:/Windows/Fonts/arialbd.ttf':text='00\:12'  ✓
//   fontfile=C\:/...:text=00\:12                            ✗ 报 No option name near '/Windows/...'
const FONT_CANDIDATES = [
  'C:/Windows/Fonts/arialbd.ttf',   // Arial Bold：数字最清楚
  'C:/Windows/Fonts/arial.ttf',
  'C:/Windows/Fonts/msyhbd.ttc',    // 微软雅黑粗
  'C:/Windows/Fonts/msyh.ttc',
  'C:/Windows/Fonts/seguisb.ttf',
]
const FONT = FONT_CANDIDATES.find((f) => { try { return fs.existsSync(f) } catch { return false } }) || ''
const stampOn = !argv.includes('--no-stamp') && Boolean(FONT)
const escColon = (s) => String(s).replace(/\\/g, '/').replace(/:/g, '\\:')
// 字号按**帧宽**算：九宫格每格固定缩到 480 宽，所以 w*0.06 落到成品上恒等于 ~29px，
// 横屏竖屏一样大。drawtext 的表达式变量只有 w/h（没有 iw/ih，那是 scale 的），别写错。
// 贴右：x = w - text_w - w*0.02（text_w 是 drawtext 自己的变量，同样只有单引号值才不冲突）。
const stampFilter = (label) =>
  `drawtext=fontfile='${escColon(FONT)}':text='${escColon(label)}'` +
  ':x=w-text_w-w*0.02:y=h*0.03:fontsize=w*0.06:fontcolor=white:borderw=2:bordercolor=black@0.9' +
  ':box=1:boxcolor=black@0.85:boxborderw=w*0.012'

const cred = JSON.parse(fs.readFileSync(accountBili('credentials.json'), 'utf8'))
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const H = { 'user-agent': UA, referer: 'https://www.bilibili.com/', cookie: `SESSDATA=${cred.sessdata}; bili_jct=${cred.bili_jct}; buvid3=${cred.buvid3}` }

const view = await (await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, { headers: H })).json()
if (view.code !== 0) { console.error(`view 失败 code=${view.code} ${view.message}`); process.exit(3) }
const { cid, title, duration, owner } = { ...view.data, owner: view.data.owner?.name }
console.log(`标题: ${title}`)
console.log(`UP: ${owner}   时长: ${duration}s   cid=${cid}`)

// 画质实测（2026-10-14）：html5 + qn=32 会被压到 360p（返回 quality=16，界面小字全糊）；
// 改 platform=pc + qn=80 可拿到 720p（返回 quality=64），依旧是普通 mp4 直链，不必碰 dash。
const p = await (await fetch(`https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=80&fnval=1&platform=pc&high_quality=1`, { headers: H })).json()
const url = p.data?.durl?.[0]?.url
if (!url) { console.error(`没拿到直链（code=${p.code}）——有些视频要登录或只有 dash 流`); process.exit(4) }
const QN = { 16: '360P', 32: '480P', 64: '720P', 80: '1080P' }
const qualityText = QN[p.data.quality] ?? String(p.data.quality ?? '?')
console.log(`实际画质: ${qualityText}`)

fs.mkdirSync(outDir, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const mp4 = path.join(outDir, `${bvid}-${stamp}.mp4`)
const sheet = path.join(outDir, `${bvid}-${stamp}-${cols}x${rows}.jpg`)

const r = await fetch(url, { headers: { 'user-agent': UA, referer: 'https://www.bilibili.com/', range: 'bytes=0-' } })
if (!r.ok) { console.error(`下载失败 HTTP ${r.status}`); process.exit(5) }
fs.writeFileSync(mp4, Buffer.from(await r.arrayBuffer()))
console.log(`已下载: ${mp4}  (${(fs.statSync(mp4).size / 1024 / 1024).toFixed(2)} MB)`)

// ── 取帧方式：优先"画面变化点"，不够再退回等间隔（2026-10-14 参考 K3 的做法）
// 画面变化由 ffmpeg 的 scene 过滤器给出：空跑一次，把 pts_time 抓出来，再从中均匀挑 N 个。
// 好处：等间隔会漏掉"只出现一两秒的关键画面"，画面变化点天然落在场景切换处。
function sceneTimes(file, th) {
  try {
    const out = execFileSync(FFMPEG, ['-hide_banner', '-i', file, '-vf',
      `select='gt(scene,${th})',metadata=print:file=-`, '-an', '-f', 'null', '-'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024 })
    const ts = [...out.matchAll(/pts_time:([0-9.]+)/g)].map((m) => Number(m[1]))
    return [...new Set(ts)].filter((t) => t > 0.2)
  } catch { return [] }
}
// 字幕带的裁剪参数（2026-12-05）：有黑边就贴着"画面区"底部裁，没有就还是老规矩底部 17%。
// 检测与换算都在 lib/video-box.mjs 里，debrief 的 ⑥b 字幕条共用同一套。
const SUBS_FALLBACK_CROP = 'crop=iw:ih*0.17:0:ih*0.83'

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const pickEvenly = (list, n) =>
  n <= 1 ? [list[0]] : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))])

const uniform = Array.from({ length: N }, (_, i) => ((i + 0.5) * duration) / N)
let times = uniform
let how = `等间隔（每 ${(duration / N).toFixed(1)} 秒一帧）`
if (!process.argv.includes('--uniform')) {
  // 阈值阶梯：录屏/讲解类画面变化平缓，0.3 常只检出几处 → 逐级放宽
  let st = [], used = 0.3
  for (const th of [0.3, 0.15, 0.08]) { used = th; st = sceneTimes(mp4, th); if (st.length >= N) break }

  if (st.length > 0) {
    // 关键设计（2026-10-14 踩过两次才定）：
    //   ① 只按"变化点里均匀挑"会出事——转场全挤在开头，中段 50 秒一帧没有，叙事线直接断
    //   ② 只按等间隔会漏掉"只闪一两秒的关键画面"
    //   ⇒ 用**等间隔当骨架保证覆盖**，再把每帧**吸附到 ±半格内最近的变化点**（吸不到就保持等间隔）
    const half = duration / N / 2
    let snapped = 0
    times = uniform.map((u) => {
      const near = st.filter((s) => Math.abs(s - u) <= half)
      if (!near.length) return u
      snapped += 1
      return near.reduce((b, s) => (Math.abs(s - u) < Math.abs(b - u) ? s : b), near[0])
    })
    how = `等间隔骨架（保覆盖）+ 吸附画面变化点（阈值 ${used} 检出 ${st.length} 处；${snapped}/${N} 帧吸到了变化点）`
  } else {
    how = `纯等间隔（阈值 0.08 也未检出变化 → 每 ${(duration / N).toFixed(1)} 秒一帧）`
  }
}
console.log(`取帧方式: ${how}`)
console.log(`时间点  : ${times.map((t, i) => `${i + 1}=${fmt(t)}`).join('  ')}`)

// 抽帧：每个时间点各抽一张原始分辨率，再拼图——这样 SHEET 与 SUBS 干净地共用同一批帧
const tmp = path.join(outDir, `.frames-${stamp}`)
fs.mkdirSync(tmp, { recursive: true })
let frameError = null
let subsCropInfo = null
try {
  try {
    times.forEach((t, i) => {
      const out = path.join(tmp, `f${String(i).padStart(2, '0')}.jpg`)
      const args = ['-y', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', mp4, '-frames:v', '1']
      if (stampOn) args.push('-vf', stampFilter(fmt(t)))
      args.push(out)
      execFileSync(FFMPEG, args, { stdio: 'inherit' })
    })
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', path.join(tmp, 'f%02d.jpg'), '-vf',
      `scale=480:-1,tile=${cols}x${rows}`, '-frames:v', '1', sheet], { stdio: 'inherit' })
    if (!fs.existsSync(sheet)) throw new Error('九宫格没生成')
    console.log(`\nSHEET: ${sheet}`)
    console.log(`时间戳: ${stampOn ? '已烧进每格左上角' : '未烧（没找到字体或加了 --no-stamp）'}`)
  } catch (e) {
    console.error('ffmpeg 抽帧失败：' + e.message)
    frameError = e
  }

  // 字幕条版：裁掉画面、只留底部字幕带再放大，竖着拼 N 条。
  // 依据（2026-10-14 实测）：这类"讲解型"视频字幕就是全部信息量，全画幅九宫格会把字幕压糊；
  // 同样预算下只留字幕带，9 条字幕能全部读清。用的是同一批帧。
  const subs = path.join(outDir, `${bvid}-${stamp}-subs.jpg`)
  if (!frameError) {
    try {
      subsCropInfo = bandCrop(detectContentBox(mp4, { ffmpeg: FFMPEG }), {
        fraction: 0.25, minFrac: 0.10, maxFrac: 0.30, fallback: SUBS_FALLBACK_CROP, what: '字幕带',
      })
      console.log(`字幕带  : ${subsCropInfo.note}`)
      execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', path.join(tmp, 'f%02d.jpg'), '-vf',
        `${subsCropInfo.vf},scale=1280:-1,tile=1x${N}`, '-frames:v', '1', subs], { stdio: 'inherit' })
      if (fs.existsSync(subs)) console.log(`SUBS:  ${subs}\n（同一批帧的字幕带，竖排 ${N} 条）`)
    } catch {
      console.log('（字幕条版生成失败，忽略——不影响 SHEET）')
    }
  }
} finally {
  // 无论 ffmpeg 成功失败都清临时帧；以前失败会留下 .frames-*。
  fs.rmSync(tmp, { recursive: true, force: true })
}
if (frameError) process.exit(6)
const subs = path.join(outDir, `${bvid}-${stamp}-subs.jpg`)

// ── 分镜清单（2026-12-04，主人定的 D 项）──────────────────────────────────
// 「第几格 = 第几秒」原本只活在这一次的 stdout 里，图存下来就跟时间轴脱钩了。
// 现在和图片放一起：<sheet>.manifest.json —— 之后回看、或者别的脚本要拿时间点，读它就行。
// 字段口径照 dsh-bili-watch 的 frames.mjs（producedBy / reacquirable / validity），但只留用得上的。
const manifestPath = sheet.replace(/\.jpg$/, '.manifest.json')
try {
  const manifest = {
    version: 1,
    kind: 'bili-watch',
    bvid,
    aid: String(view.data.aid ?? ''),
    cid: String(cid),
    title,
    up: owner,
    upMid: view.data.owner?.mid ?? '',
    duration,
    tname: view.data.tname ?? '',
    grid: `${cols}x${rows}`,
    cols,
    rows,
    quality: qualityText,
    producedAt: new Date().toISOString(),
    producedBy: { tool: 'surfcore/bili-watch', node: process.version },
    method: { kind: /吸附/.test(how) ? 'even+scene-snap' : 'uniform', detail: how },
    stamped: stampOn,
    cells: times.map((t, i) => ({ i: i + 1, t: Math.round(t * 100) / 100, label: fmt(t) })),
    sheet,
    subs: fs.existsSync(subs) ? subs : '',
    // 字幕带裁在哪（2026-12-05）：带黑边的视频按"画面区"底部裁，不留黑边
    subsCrop: subsCropInfo?.vf ?? '',
    subsCropNote: subsCropInfo?.note ?? '',
    source: {
      view: `https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`,
      playurl: `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=80&fnval=1&platform=pc`,
    },
    reacquirable: { kind: 'remote', ref: bvid, note: 'B站可重取：重下原片再抽帧' },
    validity: { state: 'valid', checkedAt: new Date().toISOString() },
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`MANIFEST: ${manifestPath}`)
  console.log(`TIMES: ${times.map((t) => fmt(t)).join(',')}`)
} catch (e) {
  console.log(`（分镜清单没写成：${String(e.message).slice(0, 120)}——不影响图片）`)
}
if (keepMp4) {
  console.log(`（原片保留: ${mp4}；加 --uniform 可强制等间隔）`)
} else {
  try { fs.rmSync(mp4, { force: true }) } catch {}
  console.log('（原片已清理；需要换参数重抽时加 --keep-mp4）')
}
if (isDefaultOutDir) {
  try { console.log(formatShotsStats(pruneShots())) } catch {}
} else {
  console.log('（自定义 outDir：跳过默认 shots 清理）')
}
console.log('（提示：这条视频若有官方字幕，先跑 `node bili.mjs subtitles <BV>` 更省也更准——' +
  '抽帧是给"字幕没官方轨、或要看画面/界面"的情况用的）')

// 观看历史：直接调 watch-video 时记一笔；被 debrief 调用时由 debrief 统一记账，避免重复。
if (!process.env.SURFCORE_WATCH_PARENT && !process.argv.includes('--no-history')) {
  const rec = appendWatch({
    at: new Date().toISOString(),
    bvid,
    aid: String(view.data.aid ?? ''),
    title,
    up: owner,
    upMid: view.data.owner?.mid ?? '',
    duration,
    tname: view.data.tname ?? '',
    mode: 'frames',
    frames: true,
    source: process.env.SURFCORE_WATCH_SOURCE || 'watch',
    sheet,
    subs: fs.existsSync(subs) ? subs : '',
  })
  if (rec.ok) console.log(`[观看历史] 已记一笔：${bvid}（抽帧）`)
}
