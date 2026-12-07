// 看图：把一个本地图片文件交给 OpenAI 兼容的视觉端点，拿回一段文字。
//
// 为什么单独成模块（2026-12-04，主人定的 A/C 项）：
//   debrief 以前最后一步是「让模型自己 read_image」—— 也就是说抽完帧还得等她手动看一遍。
//   现在脚本自己就能问一句「画面里发生了什么」，产物里直接带上结论。
//
// 端点从 config().vision 读（默认打本机反代 my2，实测能收图）：
//   vision.baseUrl / apiKey / apiKeyRef / model / thinking / maxTokens / timeoutSec / enabled
//   model 默认 dsf（deepseek-v4.1-flash）：2 秒出结果，够用。
//   ⚠️ dsf 的思考过程会混进 content（不是单独的 reasoning_content），
//      所以默认带 thinking:{type:'disabled'}；想让它想就配 thinking: true。
//   密钥不落在 surfcore 的配置里：apiKey 为空时按 apiKeyRef 去 ~/.dsh/.credentials.yaml 取
//   （DSH 自己的凭据库，键名形如 CC_SWITCH_DSH_MY2）。
//   环境变量可临时覆盖：SURFCORE_VISION_BASE / SURFCORE_VISION_KEY / SURFCORE_VISION_MODEL
//
// 失败一律返回 { ok:false, error }，不抛错 —— 看图是锦上添花，坏了不能把整条 debrief 拖死。
import fs from 'node:fs'
import path from 'node:path'
import { config } from './config.mjs'

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }

/** 从 ~/.dsh/.credentials.yaml 的 refs 段取一个密钥（只做行级解析，不引 yaml 依赖）。 */
export function keyFromCredentials(ref, dshHome = process.env.DSH_HOME || path.join(process.env.USERPROFILE || process.env.HOME || '.', '.dsh')) {
  if (!ref) return ''
  try {
    const txt = fs.readFileSync(path.join(dshHome, '.credentials.yaml'), 'utf8')
    const re = new RegExp(`^\\s+${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(.+?)\\s*$`, 'm')
    const m = txt.match(re)
    if (!m) return ''
    return m[1].replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '').trim()
  } catch { return '' }
}

/** 当前生效的视觉端点（含来源，便于报错时说清楚该改哪儿）。 */
export function visionTarget(cfg = null) {
  let root = {}
  try { root = cfg ?? config() } catch { root = {} }
  // 传了空对象就当没传（否则会静默变成「baseUrl/model 全空」的假关闭状态）
  if (root && typeof root === 'object' && Object.keys(root).length === 0) {
    try { root = config() } catch { root = {} }
  }
  // 允许传整份 config，也允许直接传 config.vision 那一小段（debrief 就是后者）
  const v = (root && (root.baseUrl !== undefined || root.model !== undefined || root.apiKeyRef !== undefined))
    ? root
    : (root?.vision ?? {})
  const baseUrl = String(process.env.SURFCORE_VISION_BASE || v.baseUrl || '').replace(/\/+$/, '')
  const envKey = String(process.env.SURFCORE_VISION_KEY || '')
  const apiKey = envKey || String(v.apiKey || '') || keyFromCredentials(String(v.apiKeyRef || ''))
  const model = String(process.env.SURFCORE_VISION_MODEL || v.model || '')
  // 只把"一定发不出去"的情况算作不可用；缺密钥仍然照发一次，让 401 自己说话
  const reason = v.enabled === false ? 'config.vision.enabled=false'
    : (!baseUrl ? 'config.vision.baseUrl 为空' : (!model ? 'config.vision.model 为空' : ''))
  return {
    enabled: v.enabled !== false && !reason,
    reason,
    baseUrl, apiKey, model,
    keySource: envKey ? 'env' : (v.apiKey ? 'config' : (apiKey ? `credentials:${v.apiKeyRef}` : 'none')),
    maxTokens: Number(v.maxTokens ?? 1200) || 1200,
    timeoutMs: Math.max(5, Number(v.timeoutSec ?? 120) || 120) * 1000,
    // 默认关思考，config.vision.thinking=true 才让它想（2026-12-05 起默认开，见 config.mjs）。
    // 开着思考时 maxTokens 必须够大：dsf 实测峰值 completion 15,937，预算给小了会 finish=length，
    // 此时正文一个字都不剩（悬崖行为，不是慢慢变差）。
    noThink: v.thinking !== true,
    // 思考强度。主人 2026-12-05 明确要「开 max 思考」，实测端点认 reasoning_effort
    // （同一句话 rt：max=30 / 不传=13 / thinking:enabled=9），所以开思考时把它一起发上去。
    // 关思考时不发 reasoning_effort —— 有的端点只认 thinking:disabled，多发一个未知字段容易 400。
    effort: String(v.effort || 'max'),
  }
}

/**
 * 问一次图。
 * @param {string} file 本地图片路径
 * @param {string} prompt 要问什么
 * @param {{model?:string, maxTokens?:number, timeoutMs?:number, detail?:string, thinking?:boolean, cfg?:object}} [opts]
 * @returns {Promise<{ok:boolean, text?:string, error?:string, model?:string, ms?:number, bytes?:number, finish?:string|null, completionTokens?:number|null}>}
 */
export async function lookAtImage(file, prompt, opts = {}) {
  const t0 = Date.now()
  const t = visionTarget(opts.cfg ?? null)
  if (!t.enabled) return { ok: false, error: '看图已关闭（config.vision.enabled=false）' }
  if (!t.baseUrl || !t.model) return { ok: false, error: '没配视觉端点（config.vision.baseUrl / model 为空）' }
  let buf
  try { buf = fs.readFileSync(file) } catch (e) { return { ok: false, error: `读不到图片：${e.message}` } }
  const ext = path.extname(file).toLowerCase()
  const mime = MIME[ext] || 'image/jpeg'
  const model = opts.model || t.model
  const noThink = opts.thinking === true ? false : (opts.thinking === false ? true : t.noThink)
  const effort = String(opts.effort || t.effort || 'max')
  const body = {
    model,
    max_tokens: Number(opts.maxTokens ?? t.maxTokens) || 1200,
    stream: false,
    // 开思考 = 显式 reasoning_effort（主人要的 max）；关思考 = thinking:disabled（实测这条路最稳）
    ...(noThink ? { thinking: { type: 'disabled' } } : { reasoning_effort: effort }),
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: String(prompt || '') },
        { type: 'image_url', image_url: { url: `data:${mime};base64,${buf.toString('base64')}`, ...(opts.detail ? { detail: opts.detail } : {}) } },
      ],
    }],
  }
  const post = (payload) => fetch(`${t.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(t.apiKey ? { authorization: `Bearer ${t.apiKey}` } : {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(Number(opts.timeoutMs ?? t.timeoutMs) || t.timeoutMs),
  })
  // 上游会抽风：实测同一个端点、同一张图，一分钟前 502「上游不可用」，一分钟后 2.4 秒正常回。
  // 反代背后挂着好几个上游（7864 转发到 7863 之类），轮到一个没起来的就 502；进程刚重启时还会直接连不上。
  // 所以 429/502/503/504 和「连不上」都要自动重来，别让一次抽风就把「今天没看图」写进产物。
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const TRANSIENT = new Set([429, 502, 503, 504])
  const RETRY_DELAYS = [700, 2000, 4000]
  // 重试包住「抛异常」和「瞬时状态码」两种失败；返回最后一次拿到的 Response，或抛出最后一次异常
  const postRetry = async (payload) => {
    let lastErr = null
    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt += 1) {
      if (attempt > 0) await sleep(RETRY_DELAYS[attempt - 1])
      try {
        const r = await post(payload)
        if (!TRANSIENT.has(r.status) || attempt === RETRY_DELAYS.length) return r
      } catch (e) {
        lastErr = e
        if (attempt === RETRY_DELAYS.length) throw e
      }
    }
    throw lastErr ?? new Error('unknown')
  }
  try {
    let r = await postRetry(body)
    // 有的端点不认 thinking / reasoning_effort，会回 400/422：把这两个可选字段都去掉再问一次，
    // 别因为它们把看图整挂
    if (!r.ok && (r.status === 400 || r.status === 422)) {
      const { thinking: _drop, reasoning_effort: _drop2, ...bare } = body
      r = await postRetry(bare)
    }
    const txt = await r.text()
    if (!r.ok) {
      const hint = TRANSIENT.has(r.status) ? `（试了 ${RETRY_DELAYS.length + 1} 次都是这个错，像是上游一直没起来）` : ''
      return { ok: false, error: `HTTP ${r.status}${hint}：${txt.slice(0, 200)}`, model, ms: Date.now() - t0, bytes: buf.length }
    }
    let j
    try { j = JSON.parse(txt) } catch { return { ok: false, error: `返回不是 JSON：${txt.slice(0, 160)}`, model, ms: Date.now() - t0 } }
    const msg = j?.choices?.[0]?.message ?? {}
    const finish = j?.choices?.[0]?.finish_reason ?? null
    const used = j?.usage?.completion_tokens ?? null
    // 有的反代把内容放在 reasoning_content / 或 content 是数组，这里都兜一下
    const text = String(
      typeof msg.content === 'string' ? msg.content
        : Array.isArray(msg.content) ? msg.content.map((c) => (typeof c === 'string' ? c : c?.text ?? '')).join('')
          : (msg.reasoning_content ?? ''),
    ).trim()
    if (!text) {
      // finish=length 是最坑的一种：预算被思考吃光，正文一个字不剩，且反代可能把整段思考
      // 塞进 content（那样反而能拿到文字）。这里给一句能直接照做的错误。
      const why = finish === 'length'
        ? `思考把预算用光了（finish=length，completion=${used ?? '?'}）；把 config.vision.maxTokens 调大，或 debrief --vision-fast 关思考`
        : `返回里没有文字（finish=${finish ?? '?'}）`
      return { ok: false, error: why, model, ms: Date.now() - t0, bytes: buf.length, finish, completionTokens: used }
    }
    return { ok: true, text, model, ms: Date.now() - t0, bytes: buf.length, finish, completionTokens: used }
  } catch (e) {
    const m = String(e?.message ?? e)
    return {
      ok: false,
      model,
      ms: Date.now() - t0,
      error: /abort|timeout/i.test(m) ? `超时（${Math.round(t.timeoutMs / 1000)}s）` : `连不上 ${t.baseUrl}：${m.slice(0, 160)}`,
    }
  }
}
