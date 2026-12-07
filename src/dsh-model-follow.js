// 「QQ 工作区用哪个模型」的纯逻辑。
//
// DSH 默认模型 = session/modelCatalog 的 default（agentDefaultModel.currentSelection()）。
// config 值 = config.json 的 dsh.provider / dsh.model / dsh.reasoningEffort（管理员写死的兜底）。

export const SOURCE_DSH_DEFAULT = 'dsh-default';
export const SOURCE_CONFIG = 'config';

function text(value) {
  return String(value ?? '').trim();
}

/** 从 session/modelCatalog 的返回里取出默认选择；provider/model 缺一不可。 */
export function defaultSelectionOf(catalog) {
  const value = catalog?.default;
  if (value === null || typeof value !== 'object') return null;
  const provider = text(value.provider);
  const model = text(value.model);
  if (provider === '' || model === '') return null;
  const reasoningEffort = text(value.reasoningEffort);
  return { provider, model, ...(reasoningEffort === '' ? {} : { reasoningEffort }) };
}

/**
 * 算出 QQ 会话该用的模型。
 * 1. followDefault !== false 且读到了默认 → 用默认；默认没给强度就沿用 config。
 * 2. 其余 → 用 config，也就是老行为。
 */
export function effectiveChatModel({ followDefault, config, defaultSelection, defaultError } = {}) {
  const cfg = config ?? {};
  const configProvider = text(cfg.provider);
  const configModel = text(cfg.model);
  const configEffort = text(cfg.reasoningEffort);

  if (followDefault !== false && defaultSelection) {
    const provider = text(defaultSelection.provider);
    const model = text(defaultSelection.model);
    if (provider !== '' && model !== '') {
      return {
        provider,
        model,
        reasoningEffort: text(defaultSelection.reasoningEffort) || configEffort,
        source: SOURCE_DSH_DEFAULT,
        overridesConfig: provider !== configProvider || model !== configModel,
      };
    }
  }
  return {
    provider: configProvider,
    model: configModel,
    reasoningEffort: configEffort,
    source: SOURCE_CONFIG,
    overridesConfig: false,
    ...(followDefault !== false && configProvider !== '' && configModel !== ''
      ? { defaultError: text(defaultError) || 'DSH 没有返回默认模型' }
      : {}),
  };
}

/**
 * 从 `session/projections` 的 values 里取出**这个会话自己记着的模型**。
 *
 * DSH 把「这个会话用哪个模型」存在会话投影 `modelSelection` 里，形状是
 * `{ lastUsed: {provider, model, reasoningEffort?}, next: {...} }`。用户在 Web GUI
 * 的模型选择器里改模型，改的就是它，并会推一条 `model/selection` 事件。
 *
 * 为什么重要：bridge 以前完全不读它，每条消息都按 config.json 重新
 * `selectModel` 一次，于是用户在 GUI 里选的模型下一条消息就被覆盖回去了。
 * 现在把这个值当作会话的权威选择，只要它存在就不再覆盖。
 *
 * `next` 优先于 `lastUsed`：前者是「这个会话接下来要用什么」，后者是上一轮实际用的，
 * 用户刚切换、还没跑过一轮时只有 `next` 是新的。
 */
export function pinnedSelectionOf(values) {
  const selection = values?.modelSelection;
  if (selection === null || typeof selection !== 'object') return null;
  for (const key of ['next', 'lastUsed']) {
    const value = selection[key];
    if (value === null || typeof value !== 'object') continue;
    const provider = text(value.provider);
    const model = text(value.model);
    if (provider === '' || model === '') continue;
    const reasoningEffort = text(value.reasoningEffort);
    return { provider, model, ...(reasoningEffort === '' ? {} : { reasoningEffort }) };
  }
  return null;
}

/**
 * 这次 sessions.selectModel() 会不会改掉全局默认。
 * 跟随成功且值相同 → false；默认值显式给了强度且不同 → true。
 */
export function writesGlobalDefault({ followed, provider, model, reasoningEffort }) {
  if (!followed) return true;
  if (text(provider) !== text(followed.provider)) return true;
  if (text(model) !== text(followed.model)) return true;
  const pinnedEffort = text(followed.reasoningEffort);
  if (pinnedEffort === '') return false;
  return pinnedEffort !== text(reasoningEffort);
}
