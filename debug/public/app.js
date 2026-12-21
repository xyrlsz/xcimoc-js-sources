'use strict';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

const FLOWS = [
  { id: 'search', label: '搜索' },
  { id: 'info', label: '详情' },
  { id: 'chapter', label: '章节' },
  { id: 'images', label: '图片' },
  { id: 'category', label: '分类' },
  { id: 'login', label: '登录' },
  { id: 'custom', label: '直接调用' },
];

const CUSTOM_METHODS = [
  'getSearchRequest', 'parseSearch',
  'getInfoRequest', 'parseInfo',
  'getChapterRequest', 'parseChapter',
  'getImagesRequest', 'parseImages',
  'getLazyRequest', 'parseLazy',
  'getCheckRequest', 'parseCheck',
  'getCategories', 'getCategoryRequest', 'parseCategory',
  'getUrl', 'getHeader',
  'login', 'getLoginState', 'logout', 'getSettings', 'onSettingsAction',
  'getRegisterUrl',
];

const FLOW_FIELDS = {
  search: [
    { k: 'keyword', label: '搜索关键词', type: 'text', def: '海贼王', hint: '输入要搜索的漫画名称或关键词，例如：海贼王。' },
    { k: 'page', label: '页码', type: 'number', def: 1, hint: '从第几页开始搜索，通常填 1。' },
  ],
  info: [
    { k: 'cid', label: '漫画 ID（cid）', type: 'text', def: '', hint: '填写漫画唯一 ID；可从搜索流程结果中的 cid 字段复制。' },
  ],
  chapter: [
    { k: 'cid', label: '漫画 ID（cid）', type: 'text', def: '', hint: '填写漫画唯一 ID；此流程会先请求详情并自动解析章节，不需要单独填写章节 ID。' },
    { k: 'comicJson', label: '漫画信息覆盖（可选）', type: 'text', def: '', hint: '仅在需要覆盖详情解析结果时填写 comic 对象 JSON；一般留空即可。' },
  ],
  images: [
    { k: 'cid', label: '漫画 ID（cid）', type: 'text', def: '', hint: '填写漫画唯一 ID；可从搜索结果或详情结果中复制。' },
    { k: 'path', label: '章节 ID / path', type: 'text', def: '', hint: '填写要读取图片的章节标识或 path；可从章节流程结果中的章节项复制。' },
  ],
  category: [
    { k: 'format', label: '分类请求模板（format）', type: 'text', def: '', hint: '可选；留空时自动读取漫画源的分类配置。' },
    { k: 'subject', label: '题材（subject）', type: 'text', def: '', hint: '题材筛选值；留空表示全部，具体值取决于漫画源。' },
    { k: 'area', label: '地区（area）', type: 'text', def: '', hint: '地区筛选值；留空表示全部，具体值取决于漫画源。' },
    { k: 'reader', label: '受众（reader）', type: 'text', def: '', hint: '受众筛选值；留空表示全部，具体值取决于漫画源。' },
    { k: 'year', label: '年份（year）', type: 'text', def: '', hint: '年份筛选值；留空表示全部，例如：2024。' },
    { k: 'progress', label: '连载状态（progress）', type: 'text', def: '', hint: '连载状态筛选值；留空表示全部，具体值取决于漫画源。' },
    { k: 'order', label: '排序（order）', type: 'text', def: '', hint: '排序方式；留空使用默认排序，具体值取决于漫画源。' },
    { k: 'page', label: '页码', type: 'number', def: 1, hint: '分类结果页码，从 1 开始。' },
  ],
  login: [
    { k: 'account', label: '账号', type: 'text', def: '', hint: '填写该漫画源的登录账号。' },
    { k: 'password', label: '密码', type: 'password', def: '', hint: '填写该漫画源的登录密码。' },
  ],
  custom: [],
};

const CUSTOM_METHOD_HINTS = {
  getSearchRequest: '参数示例：["海贼王", 1]（关键词、页码）。',
  parseSearch: '参数示例：["搜索结果 HTML", 1]（响应 HTML、页码）。',
  getInfoRequest: '参数示例：["漫画ID"]。',
  parseInfo: '参数示例：["漫画详情 HTML", "漫画ID"]。',
  getChapterRequest: '参数示例：["漫画详情 HTML", "漫画ID"]。',
  parseChapter: '参数示例：["章节页面 HTML", 漫画信息对象]。',
  getImagesRequest: '参数示例：["漫画ID", "章节 path"]。',
  parseImages: '参数示例：["图片页面 HTML"]。',
  getCategoryRequest: '参数示例：["分类请求模板", 1]（模板、页码）。',
  parseCategory: '参数示例：["分类页面 HTML", 1]（响应 HTML、页码）。',
  login: '参数示例：["账号", "密码"]。',
};

let SOURCES = [];
let currentFlow = 'search';
let inputValues = {};

async function loadSources() {
  const sel = $('#source');
  const previous = sel.value;
  try {
    const res = await fetch('/api/sources');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    SOURCES = await res.json();
    sel.innerHTML = '';
    SOURCES.forEach((s) => {
      const opt = el('option');
      opt.value = s.url;
      opt.textContent = `${s.title} (type=${s.type}, v${s.version})${s.webview ? ' [WebView]' : ''}`;
      sel.appendChild(opt);
    });
    if (SOURCES.length) {
      const existing = SOURCES.find((s) => s.url === previous);
      // 首次打开时优先选中热辣漫画源，刷新时保留用户当前选择。
      const initial = SOURCES.find((s) => s.url.includes('hotmanga')) || SOURCES[0];
      sel.value = (existing || initial).url;
    }
    $('#runHint').textContent = '';
  } catch (e) {
    $('#runHint').textContent = '加载源列表失败：' + e.message;
  }
  renderSourceInfo();
  renderTabs();
  renderForm();
}

function renderSourceInfo() {
  const info = $('#sourceInfo');
  info.innerHTML = '';
  const source = SOURCES.find((s) => s.url === $('#source').value);
  if (!source) return;

  const heading = el('div', 'source-info-head');
  heading.appendChild(el('strong', '', source.title));
  heading.appendChild(el('span', 'source-version', `v${source.version}`));
  info.appendChild(heading);

  const rows = [
    ['类型', String(source.type)],
    ['站点', source.baseUrl || '—'],
    ['脚本', source.url],
  ];
  rows.forEach(([label, value]) => {
    const row = el('div', 'source-info-row');
    row.appendChild(el('span', 'source-info-label', label));
    row.appendChild(el('span', 'source-info-value', value));
    info.appendChild(row);
  });
  if (source.webview) {
    info.appendChild(el('span', 'source-capability', '需要 WebView 渲染'));
  }
}

function renderTabs() {
  const tabs = $('#tabs');
  tabs.innerHTML = '';
  FLOWS.forEach((f) => {
    const b = el('button', 'tab' + (f.id === currentFlow ? ' active' : ''), f.label);
    b.onclick = () => { currentFlow = f.id; renderTabs(); renderForm(); };
    tabs.appendChild(b);
  });
}

function renderForm() {
  const form = $('#form');
  form.innerHTML = '';
  inputValues = {};
  if (currentFlow === 'custom') {
    // 方法选择 + JSON 参数
    const mSel = el('select');
    CUSTOM_METHODS.forEach((m) => {
      const o = el('option');
      o.value = m; o.textContent = m;
      mSel.appendChild(o);
    });
    mSel.value = 'getSearchRequest';
    const row = el('div', 'field');
    mSel.id = 'custom-method';
    const methodLabel = el('label', '', '方法');
    methodLabel.htmlFor = mSel.id;
    row.appendChild(methodLabel);
    row.appendChild(mSel);
    row.appendChild(el('div', 'field-hint', '选择要调用的源方法；不确定参数时可点「源码」查看该方法定义。'));
    form.appendChild(row);

    const ta = el('textarea', 'argbox');
    ta.id = 'custom-args';
    ta.placeholder = '按上方示例填写 JSON 数组参数';
    const row2 = el('div', 'field');
    const argsLabel = el('label', '', '参数（JSON 数组）');
    argsLabel.htmlFor = ta.id;
    row2.appendChild(argsLabel);
    row2.appendChild(ta);
    const methodHint = el('div', 'field-hint');
    const updateMethodHint = () => {
      methodHint.textContent = CUSTOM_METHOD_HINTS[mSel.value]
        || '此方法的参数由漫画源实现决定；请按源码中的方法定义填写 JSON 数组，无参数方法填写 []。';
    };
    mSel.addEventListener('change', updateMethodHint);
    updateMethodHint();
    row2.appendChild(methodHint);
    form.appendChild(row2);
    inputValues._method = mSel;
    inputValues._args = ta;
    return;
  }
  (FLOW_FIELDS[currentFlow] || []).forEach((f) => {
    const row = el('div', 'field');
    const inp = el('input');
    inp.id = 'field-' + f.k;
    const label = el('label', '', f.label);
    label.htmlFor = inp.id;
    row.appendChild(label);
    inp.type = f.type;
    if (f.def !== undefined) inp.value = f.def;
    inp.dataset.key = f.k;
    row.appendChild(inp);
    if (f.hint) row.appendChild(el('div', 'field-hint', f.hint));
    form.appendChild(row);
  });
}

function collectParams() {
  const params = {};
  $('#form').querySelectorAll('input[data-key]').forEach((i) => {
    params[i.dataset.key] = i.type === 'number' ? Number(i.value) : i.value;
  });
  return params;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function truncate(s, n) {
  if (typeof s !== 'string') return s;
  return s.length <= n ? s : s.slice(0, n) + '\n…（截断，共 ' + s.length + ' 字符）';
}

function renderValue(label, val, expandable) {
  const wrap = el('div', 'value');
  wrap.appendChild(el('div', 'value-label', label));
  const pre = el('pre', 'json');
  pre.textContent = pretty(val);
  if (expandable) pre.classList.add('expandable');
  wrap.appendChild(pre);
  return wrap;
}

function pretty(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); }
}

/** 渲染步骤：把 webview 渲染步骤的元信息展示出来。 */
function renderWebviewMeta(result) {
  const info = [];
  if (result && result.finalUrl) info.push('最终地址: ' + result.finalUrl);
  if (result && result.ms) info.push('渲染耗时: ' + result.ms + 'ms');
  if (result && result.cfDetected) {
    if (result.cfResolved) info.push('✅ Cloudflare 挑战已自动通过');
    else if (result.cfTimeout) info.push('⚠️ Cloudflare 挑战等待超时（可设 WEBVIEW_HEADFUL=1 人工验证）');
    else info.push('ℹ️ 检测到 Cloudflare 挑战');
  }
  if (!info.length) return null;
  const wrap = el('div', 'value');
  wrap.appendChild(el('div', 'value-label', 'WebView 渲染'));
  const pre = el('pre', 'json');
  pre.textContent = info.join('\n');
  wrap.appendChild(pre);
  return wrap;
}

function renderStep(step) {
  const card = el('div', 'card');
  const head = el('div', 'card-head');
  head.appendChild(el('span', 'step', step.step));
  const badge = el('span', 'badge ' + (step.ok ? 'ok' : 'err'), step.ok ? 'OK' : '失败');
  head.appendChild(badge);
  card.appendChild(head);

  if (step.error) {
    card.appendChild(el('div', 'errmsg', step.error));
    if (step.stack) card.appendChild(el('pre', 'stack', truncate(step.stack, 1500)));
  }
  if ('result' in step && step.result !== undefined) {
    if (step.step === 'webview') {
      const meta = renderWebviewMeta(step.result);
      if (meta) card.appendChild(meta);
      card.appendChild(renderValue('响应（渲染后 HTML）', step.result.body, true));
    } else {
      const isBody = step.step === 'fetch';
      card.appendChild(renderValue(isBody ? '响应' : '结果', step.result, true));
    }
  }
  if (step.meta) {
    card.appendChild(renderValue('元数据', step.meta));
  }
  if (step.logs && step.logs.length) {
    const logWrap = el('details', 'logwrap');
    logWrap.appendChild(el('summary', '日志 (' + step.logs.length + ')'));
    const pre = el('pre', 'json');
    pre.textContent = step.logs.join('\n');
    logWrap.appendChild(pre);
    card.appendChild(logWrap);
  }
  return card;
}

function renderResult(data) {
  const box = $('#results');
  box.innerHTML = '';
  if (!data.ok) {
    const card = el('div', 'card');
    card.appendChild(el('div', 'errmsg', data.error || '未知错误'));
    box.appendChild(card);
    return;
  }
  if (data.steps && data.steps.length) {
    data.steps.forEach((s) => box.appendChild(renderStep(s)));
  } else {
    box.appendChild(renderStep({ step: '结果', ok: true, result: data.result }));
  }
  box.scrollTop = 0;
}

function setDlogs(msgs) {
  $('#dlogs').textContent = (msgs || []).join('\n') || '（无）';
}

async function run() {
  const sourceFile = $('#source').value;
  if (!sourceFile) return;
  $('#run').disabled = true;
  $('#run').textContent = '⏳ 运行中…';
  setDlogs([]);
  try {
    let payload;
    if (currentFlow === 'custom') {
      const method = inputValues._method ? inputValues._method.value : 'getSearchRequest';
      let args = [];
      try { args = JSON.parse(inputValues._args ? inputValues._args.value : '[]'); }
      catch (e) {
        $('#runHint').textContent = '参数不是合法 JSON 数组：' + e.message;
        return;
      }
      payload = { sourceFile, flow: 'custom', params: { method, args } };
    } else {
      payload = { sourceFile, flow: currentFlow, params: collectParams() };
    }
    const res = await fetch('/api/flow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    $('#runHint').textContent = '';
    renderResult(data);
    // 收集各步日志
    const logs = [];
    (data.steps || []).forEach((s) => { (s.logs || []).forEach((l) => logs.push(l)); });
    setDlogs(logs);
  } catch (e) {
    $('#runHint').textContent = '请求失败：' + e.message;
  } finally {
    $('#run').disabled = false;
    $('#run').textContent = '▶ 运行';
  }
}

async function viewSource() {
  const sourceFile = $('#source').value;
  if (!sourceFile) return;
  try {
    const res = await fetch('/api/script?file=' + encodeURIComponent(sourceFile));
    const txt = await res.text();
    $('#sourceCode').textContent = txt;
    $('#sourceModal').showModal();
  } catch (e) {
    alert('加载源码失败：' + e.message);
  }
}

$('#run').addEventListener('click', run);
$('#refresh').addEventListener('click', loadSources);
$('#viewSource').addEventListener('click', viewSource);
$('#source').addEventListener('change', renderSourceInfo);
$('#closeModal').addEventListener('click', () => $('#sourceModal').close());
$('#sourceModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) $('#sourceModal').close();
});
// 回车触发运行
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'password') run();
});

loadSources();
