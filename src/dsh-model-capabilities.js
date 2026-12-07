// 模型「认不认图片」——从 DSH profile 的配置里直接读，不再靠模型目录猜。
//
// 背景：`session/modelCatalog` 只回 `{ id, name, reasoning }`，根本没有
// `inputModalities` / `capabilities` 这类能力字段（2026-12-04 实测 48 个模型全是
// undefined），于是 bridge 的 detectImageInput 永远查不到东西，只能落回设置页那个
// 全局开关——auto 模式下等于所有模型都被当成「不支持图片」。
//
// 真正的声明在 profile 的 `cordis.patch.yml` 里：
//
//   - id: llm-pi-ai
//     config:
//       providers:
//         my2:
//           models:
//             - id: deepseek-v4-pro
//               input: [text, image]     # ← 这里
//
// 所以这里只做一件小事：扫 profile、把 `provider/model -> 支持图片?` 摊成一张表。
// 纯读取，不写任何东西；读不到就是 null，调用方继续走原来的兜底。
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const IMAGE_RE = /image|vision|image_url/i;
// profile 是用户手动改的文件，改了要能自己察觉；60 秒足够，且不用挂 fs.watch。
const CACHE_TTL_MS = 60_000;

let cache = { at: 0, map: new Map(), notes: [] };

function imageListed(input) {
  if (!Array.isArray(input)) return null;
  return input.some((m) => IMAGE_RE.test(String(m?.id ?? m?.type ?? m)));
}

/** 从一个已解析的 cordis.patch.yml 文档里抽出 `provider/model -> boolean`。 */
export function inputsFromPatch(doc) {
  const map = new Map();
  const nodes = Array.isArray(doc) ? doc : (Array.isArray(doc?.patch) ? doc.patch : []);
  for (const node of nodes) {
    const providers = node?.config?.providers;
    if (!providers || typeof providers !== 'object') continue;
    for (const [provider, conf] of Object.entries(providers)) {
      for (const entry of Array.isArray(conf?.models) ? conf.models : []) {
        const id = String(entry?.id ?? '').trim();
        if (!id) continue;
        const support = imageListed(entry?.input);
        if (support === null) continue; // 没写 input 就不下结论，别覆盖默认值
        map.set(`${provider}/${id}`, support);
      }
    }
  }
  return map;
}

function profileFiles(dshHome) {
  const root = path.join(String(dshHome || ''), 'profiles');
  let names = [];
  try {
    names = fs.readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const file = path.join(root, name, 'cordis.patch.yml');
    try {
      out.push({ name, file, mtime: fs.statSync(file).mtimeMs, text: fs.readFileSync(file, 'utf8') });
    } catch { /* 没这个文件就跳过 */ }
  }
  return out;
}

/**
 * 扫所有 profile，合并成一张 `provider/model -> boolean` 表。
 * 多个 profile 声明不一致时以**最近改过的那个**为准（用户刚调的配置更可信）。
 */
export function readModelInputs(dshHome, { force = false } = {}) {
  if (!force && Date.now() - cache.at < CACHE_TTL_MS) return cache;
  const map = new Map();
  const notes = [];
  const files = profileFiles(dshHome).sort((a, b) => a.mtime - b.mtime); // 旧的先写，新的覆盖
  for (const f of files) {
    let doc;
    try {
      doc = yaml.load(f.text);
    } catch (error) {
      notes.push(`${f.name}: YAML 解析失败（${error?.message ?? error}）`);
      continue;
    }
    const one = inputsFromPatch(doc);
    for (const [key, value] of one) map.set(key, value);
    if (one.size) notes.push(`${f.name}: ${one.size} 条模型声明`);
  }
  cache = { at: Date.now(), map, notes };
  return cache;
}

/**
 * 查一个模型认不认图片。
 * @returns {boolean|null} null = 所有 profile 都没声明（调用方继续自己判断）
 */
export function profileImageInput(provider, model, { dshHome, force = false } = {}) {
  const p = String(provider ?? '').trim();
  const m = String(model ?? '').trim();
  if (!p || !m) return null;
  const table = readModelInputs(dshHome, { force });
  const hit = table.map.get(`${p}/${m}`);
  return typeof hit === 'boolean' ? hit : null;
}

/** 给测试/诊断用：清掉进程内缓存。 */
export function resetModelInputCache() {
  cache = { at: 0, map: new Map(), notes: [] };
}
