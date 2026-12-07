// 画面区检测：找出"真正有画面"的那块矩形，用来避开上下（左右）黑边。
//
// 为什么有它（2026-12-05，主人同意的改动）：
//   BV1iLYm6VET3 是"竖屏画布里塞横屏录屏"——帧 720x1280，真正有画面的只有 720x1012+0+38，
//   下面 230px 全是黑的。而字幕带原来固定从 ih*0.83 起裁（= 底部 17%），
//   整条正好落在黑边上 → SUBS 抽出来是纯黑，这条路径等于废掉。
//
// 做法：cropdetect 按 1 帧/秒采样，取**出现最多的那个框**（不用最后一帧——画面内容会飘，
//   实测同一视频里框高在 978~1094 之间抖），再把带子定位到**这个框的底部**。
//   没有黑边（框≈整帧）时走调用方给的 fallback，老行为一个字节都不变。
import { spawnSync } from 'node:child_process'

/**
 * @param {string} file 视频路径
 * @param {{ffmpeg: string, seconds?: number}} opts
 * @returns {null | {frameW:number, frameH:number, box:{w:number,h:number,x:number,y:number},
 *                   stable:boolean, samples:number, distinct:number}}
 */
export function detectContentBox(file, { ffmpeg, seconds = 120 } = {}) {
  if (!ffmpeg || !file) return null
  try {
    const r = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-t', String(seconds), '-i', file, '-vf',
      'fps=1,cropdetect=limit=24:round=2:reset=0', '-an', '-f', 'null', '-'],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    const txt = String(r.stderr ?? '')
    const boxes = [...txt.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)]
      .map((m) => ({ w: +m[1], h: +m[2], x: +m[3], y: +m[4] }))
    if (!boxes.length) return null
    const cnt = new Map()
    for (const b of boxes) {
      const k = `${b.w}:${b.h}:${b.x}:${b.y}`
      if (!cnt.has(k)) cnt.set(k, { c: 0, b })
      cnt.get(k).c += 1
    }
    const sorted = [...cnt.values()].sort((a, b) => b.c - a.c)
    const best = sorted[0]
    // 多数票不足 30% ⇒ 画面一直在变，这个框不可信，让调用方按"没有黑边"处理
    const stable = best.c / boxes.length >= 0.3
    const m = txt.match(/Video:.*?,\s*(\d{3,5})x(\d{2,5})/)
    return {
      frameW: m ? +m[1] : 0,
      frameH: m ? +m[2] : 0,
      box: best.b,
      stable,
      samples: boxes.length,
      distinct: sorted.length,
    }
  } catch { return null }
}

/**
 * 把"裁一条带子"翻译成 ffmpeg 的 crop 参数。
 * 有黑边 → 贴着画面区底部裁，带高取画面区高度的 fraction；
 * 没黑边 → 原样返回 fallback（保持老行为）。
 *
 * @param {ReturnType<typeof detectContentBox>} info
 * @param {{fraction?:number, minFrac?:number, maxFrac?:number, fallback:string, what?:string}} opts
 * @returns {{vf:string, note:string, boxed:boolean}}
 */
export function bandCrop(info, { fraction = 0.25, minFrac = 0.10, maxFrac = 0.30, fallback, what = '字幕带' } = {}) {
  const plain = (why) => ({ vf: fallback, note: why, boxed: false })
  if (!info || !info.stable || !info.box) return plain('没检出黑边，按老参数裁')
  const { box, frameW, frameH } = info
  const fullW = frameW > 0 && box.w >= frameW * 0.98
  const fullH = frameH > 0 && box.h >= frameH * 0.98
  if (fullW && fullH) return plain('整帧都是画面，按老参数裁')
  let bandH = Math.round(box.h * fraction)
  if (frameH > 0) {
    bandH = Math.max(Math.round(frameH * minFrac), Math.min(bandH, Math.round(frameH * maxFrac)))
    bandH = Math.min(bandH, box.h)
  }
  const bandY = box.y + box.h - bandH
  return {
    vf: `crop=${box.w}:${bandH}:${box.x}:${bandY}`,
    note: `${what}贴着画面区底部裁 ${box.w}x${bandH}+${box.x}+${bandY}` +
      `（画面区 ${box.w}x${box.h}+${box.x}+${box.y}，有黑边）`,
    boxed: true,
  }
}
