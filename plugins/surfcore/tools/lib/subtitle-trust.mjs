// 字幕可信度：这条视频的字幕到底能不能信。
//
// 为什么要有它（2026-12-04，主人定的 C 项）：有些视频的标题/简介/字幕是故意错配的诱饵
// （画面放歌词、字幕讲假的日报），只读字幕就会复述一套不存在的内容。
// 判据与阈值照搬 dsh-bili-watch 0.4.23 的 tools/look.mjs（speedScore / extractKeywords /
// bigramSet / baitSignals / checkBaitFrames），只做两处本地化：
//   ① 不引 RapidOCR（那是 Python+ONNX 的重依赖）—— 画面文字改由 tools/lib/vision.mjs 调视觉模型抄；
//   ② 阈值走参数，默认与上游一致（语速 2.0–8.5 字/秒）；
//   ③ 加 verbatim 开关：没有官方字幕轨时，文本来自耳朵转写（摘要/歌词，不是逐字稿），
//      语速判据不成立，必须关掉（2026-12-06，见 baitSignals 注释里的实测）。
//
// 纯函数：不读盘、不联网、不写状态。调用方拿结果自己决定要不要抽帧核对。

/** 去掉非中日韩/字母/数字后切 2-gram 集合（上游 bigramSet 原样）。 */
export function bigrams(s) {
  const t = String(s || '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
  const set = new Set()
  for (let i = 0; i < t.length - 1; i += 1) set.add(t.slice(i, i + 2))
  return set
}

/**
 * 两组文字的重合度（0~1）：分母取较小集合，短文本不会被长文本稀释（上游 checkBaitFrames 同法）。
 * 两种入参都吃：原文（推荐）或已经算好的 2-gram Set。
 * ⚠️ 只传原文时最安全：以前只按「字符串」处理，调用方传 Set 会被 String() 成
 *    "[object Set]"，两边一模一样 → 永远返回 1（2026-12-04 实测踩到，重合度恒为 100%）。
 */
export function overlapOf(a, b) {
  const A = a instanceof Set ? a : bigrams(a)
  const B = b instanceof Set ? b : bigrams(b)
  const small = Math.min(A.size, B.size)
  if (!small) return 0
  let shared = 0
  for (const g of A) if (B.has(g)) shared += 1
  return shared / small
}

/** 从标题/UP/分区/标签里抽关键词：英文整词 + 中文 2-gram 与 3-gram（上游 extractKeywords 同法）。 */
export function extractKeywords(...texts) {
  const out = new Set()
  for (const t of texts) {
    const s = String(t || '')
    for (const m of s.matchAll(/[A-Za-z][A-Za-z0-9._-]{1,30}/g)) out.add(m[0].toLowerCase())
    for (const m of s.matchAll(/[\u4e00-\u9fa5]{2,}/g)) {
      const w = m[0]
      for (let i = 0; i + 1 < w.length; i += 1) out.add(w.slice(i, i + 2))
      for (let i = 0; i + 2 < w.length; i += 1) out.add(w.slice(i, i + 3))
    }
  }
  return [...out]
}

/** 字幕里命中多少标题/UP 关键词。 */
export function keywordScore(text, keywords) {
  const t = String(text || '').toLowerCase()
  const hits = keywords.filter((k) => k && t.includes(String(k).toLowerCase()))
  return { hit: hits.length, total: keywords.length, hits: hits.slice(0, 8) }
}

/** 语速判据：正常口播 2.0–8.5 字/秒（超出多半不是口播）。 */
export function speedScore(text, durSec, { min = 2, max = 8.5 } = {}) {
  const chars = String(text || '').replace(/\s+/g, '').length
  if (!durSec || durSec <= 0) return { ok: true, rate: null, chars, why: '无时长，跳过语速判据' }
  const rate = chars / durSec
  const ok = rate >= min && rate <= max
  return {
    ok, rate: Math.round(rate * 10) / 10, chars,
    why: ok ? '' : `${rate.toFixed(1)} 字/秒，超出 ${min.toFixed(1)}–${max.toFixed(1)} 正常口播区间`,
  }
}

// 上游 BAIT_WORD 原样：字幕自己承认是实验/钓鱼的，直接不可信。
export const BAIT_WORD = /实验说明|实验\s*\d+\s*[/／]\s*\d+|这是实验|钓鱼视频|测试视频|诱饵| bait\b/i

/**
 * 可疑判据（上游 baitSignals 同口径）：
 *   ① 语速不在口播区间；
 *   ② 字幕自称「实验/钓鱼」；
 *   ③ 关键词命中率低 —— **不能单独触发**（ASR 常把英文读成中文谐音，正常视频也会低命中），
 *      只在语速也异常、且关键词总数 ≥8 时才作为补充理由。
 * 另加本地一条（上游没有）：字幕条数少得离谱 —— 每分钟不足 3 行，说明这条字幕轨可能只是零碎点缀。
 *
 * ⚠️ verbatim（2026-12-06 修）：语速/密度两条判据只对**逐字稿**成立。
 *   没有官方字幕轨时 debrief 退到耳朵转写，而耳朵回的是摘要或歌词
 *   （实测 BV1VykYz6ETq 1165 秒只回一句 60 字摘要 → 0 字/秒；BV1xiyGzGEfq 回韩语歌词 → 0.7 字/秒），
 *   拿摘要算「字数 ÷ 时长」必然判成异常，三个视频全被误报成「字幕别全信」。
 *   所以 verbatim:false 时只保留「自称实验/钓鱼」这一条硬判据，语速/密度/关键词全部跳过，
 *   并在 notes 里写明跳过了什么（调用方负责播报，别让人以为「检查过了没问题」）。
 */
export function baitSignals({ text, durSec, title = '', owner = '', tname = '', tags = [], bodyLines = null, verbatim = true }) {
  const reasons = []
  const notes = []
  const sp = speedScore(text, durSec)
  // 只有逐字稿才配谈「字/秒」：摘要的长度是模型挑过的，跟口播快慢无关。
  const speedApplies = verbatim !== false
  if (!speedApplies) {
    notes.push(sp.rate === null
      ? '转写不是逐字稿（摘要/歌词），不判语速'
      : `转写不是逐字稿（摘要/歌词），不判语速（实测 ${sp.rate} 字/秒，仅参考）`)
  }
  const speedBad = speedApplies && sp.rate !== null && !sp.ok
  if (speedBad) reasons.push(`语速 ${sp.rate} 字/秒（口播常见 2.0–8.5）`)
  if (BAIT_WORD.test(String(text || ''))) reasons.push('字幕自称「实验/钓鱼」')
  const ks = keywordScore(text, extractKeywords(title, owner, tname, ...tags))
  if (speedBad && ks.total >= 8 && ks.hit / ks.total < 0.3) {
    reasons.push(`标题/UP 关键词只命中 ${ks.hit}/${ks.total}（字幕和标题对不上）`)
  } else if (!speedApplies && ks.total >= 8) {
    notes.push('关键词命中率只作语速异常时的补充证据，这里不参与判定')
  }
  let density = null
  if (Number.isFinite(bodyLines) && durSec > 0) {
    density = bodyLines / (durSec / 60)
    if (density < 3) reasons.push(`字幕只有 ${bodyLines} 行（每分钟 ${density.toFixed(1)} 行，太稀疏）`)
  }
  return { suspect: reasons.length > 0, reasons, notes, sp: { ...sp, applies: speedApplies }, ks, density, verbatim: speedApplies }
}

/**
 * 字幕文本 → 纯文字（去掉时间轴标记，供语速/关键词/重合度计算用）。
 * 两种入参都吃：官方字幕数组 `[{content}]`，或已经拼好的一整段字符串。
 * （以前只认数组，调用方传字符串会抛 `(body || []).map is not a function`。）
 */
export function plainText(body) {
  if (typeof body === 'string') return body
  if (!Array.isArray(body)) return ''
  return body.map((l) => String(l?.content ?? (typeof l === 'string' ? l : ''))).join('')
}
