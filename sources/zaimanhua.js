const apiBaseUrl = 'https://v4api.zaimanhua.com';
const pcBaseUrl = 'https://manhua.zaimanhua.com';
const accountBaseUrl = 'https://account-api.zaimanhua.com';
const API_VERSION = '2.2.5';
const API_CHANNEL = '101_01_01_000';

// ---- 登录工具 ----
function readLogin() {
    var l = getLogin();
    if (!l) return null;
    try { return JSON.parse(l); } catch (e) { return null; }
}

function tokenExpired(token) {
    try {
        var parts = String(token || '').split('.');
        if (parts.length !== 3) return false;
        var payload = JSON.parse(base64UrlDecode(parts[1]));
        return !!(payload && payload.exp && payload.exp * 1000 <= Date.now());
    } catch (e) {
        return false;
    }
}

function tokenFromResponse(body) {
    try {
        var json = JSON.parse(body);
        var data = json && json.data;
        var token = (data && (data.token
            || (data.user && data.user.token)
            || (data.userInfo && data.userInfo.token))) || '';
        var uid = (data && ((data.user && data.user.uid) || (data.userInfo && data.userInfo.uid))) || '';
        return {
            token: token,
            uid: uid,
            errmsg: (json && (json.errmsg || json.msg)) || ''
        };
    } catch (e) {
        return null;
    }
}

function doLogin(username, password) {
    var passwdMd5 = md5(password);
    var form = 'username=' + encodeURIComponent(username) + '&passwd=' + passwdMd5;
    var res = fetch(accountBaseUrl + '/v1/login/passwd', {
        method: 'POST',
        contentType: 'application/x-www-form-urlencoded;charset=utf-8',
        headers: {
            'User-Agent': 'Dart/3.6 (dart:io)',
            'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
            'Referer': 'https://i.zaimanhua.com/login'
        },
        body: form
    });
    log('[login] account-api status=' + (res ? res.status : 'null') + ' bodyLen=' + ((res && res.body) ? res.body.length : 0));
    var parsed = (res && res.status === 200 && res.body) ? tokenFromResponse(res.body) : null;

    if (!parsed) {
        res = fetch('https://i.zaimanhua.com/lpi/v1/login/passwd?username=' + encodeURIComponent(username) + '&passwd=' + passwdMd5, {
            method: 'POST',
            headers: { 'Referer': 'https://i.zaimanhua.com/login' }
        });
        log('[login] legacy status=' + (res ? res.status : 'null') + ' bodyLen=' + ((res && res.body) ? res.body.length : 0));
        parsed = (res && res.status === 200 && res.body) ? tokenFromResponse(res.body) : null;
    }

    if (parsed && parsed.token) {
        setLogin(JSON.stringify({
            token: parsed.token,
            uid: String(parsed.uid || ''),
            username: username,
            password: password
        }));
        log('[login] success, token saved, uid=' + parsed.uid);
        return { success: true, message: '登录成功' };
    }

    var msg = parsed && parsed.errmsg ? parsed.errmsg : '';
    if (!msg) msg = res && res.status ? ('登录失败(' + res.status + ')') : '网络错误';
    log('[login] failed: ' + msg);
    return { success: false, message: msg };
}

function ensureToken() {
    var o = readLogin();
    if (!o) return '';
    var token = o.token || '';
    if (token && !tokenExpired(token)) return token;
    var account = o.username || o.account || '';
    var password = o.password || '';
    if (account && password) {
        log('[login] token missing/expired, trying re-login');
        var r = doLogin(account, password);
        if (r && r.success) {
            var next = readLogin();
            if (next && next.token) return next.token;
        }
    }
    return '';
}

function authHeaders(platform) {
    var h = { 'User-Agent': 'Dart/3.6 (dart:io)', platform: platform || 'android' };
    var t = ensureToken();
    if (t) h['authorization'] = 'Bearer ' + t;
    return h;
}

function isFinishText(text) {
    return text !== null && (text.indexOf('完结') >= 0 || text.indexOf('Completed') >= 0 || text.indexOf('完結') >= 0);
}

// ============================================================
// 分类自动更新 / 持久化
// ============================================================
var CATEGORY_KEY = 'zaimanhua_categories';
var CATEGORY_TIME_KEY = 'zaimanhua_categories_updated';

// 分类组 id → getCategories() 键名映射
// classifyList 中：id=1 题材，id=6 读者群，id=5 进度，id=4 地域
var ZM_CLASSIFY_MAP = { 1: 'subject', 6: 'reader', 5: 'progress', 4: 'area' };

// 内置默认分类（首次更新成功前 / 离线时兜底）
var DEFAULT_CATEGORIES = {
    subject: [
        { title: '全部', value: '0' }, { title: '冒险', value: '4' },
        { title: '欢乐向', value: '5' }, { title: '格斗', value: '6' },
        { title: '科幻', value: '7' }, { title: '爱情', value: '8' },
        { title: '侦探', value: '9' }, { title: '竞技', value: '10' },
        { title: '魔法', value: '11' }, { title: '神鬼', value: '12' },
        { title: '校园', value: '13' }, { title: '惊悚', value: '14' },
        { title: '其他', value: '16' }, { title: '四格', value: '17' },
        { title: '亲情', value: '3242' }, { title: 'ゆり', value: '3243' },
        { title: '秀吉', value: '3244' }, { title: '悬疑', value: '3245' },
        { title: '纯爱', value: '3246' }, { title: '热血', value: '3248' },
        { title: '泛爱', value: '3249' }, { title: '历史', value: '3250' },
        { title: '战争', value: '3251' }, { title: '萌系', value: '3252' },
        { title: '宅系', value: '3253' }, { title: '治愈', value: '3254' },
        { title: '励志', value: '3255' }, { title: '武侠', value: '3324' },
        { title: '机战', value: '3325' }, { title: '音乐舞蹈', value: '3326' },
        { title: '美食', value: '3327' }, { title: '职场', value: '3328' },
        { title: '西方魔幻', value: '3365' }, { title: '高清单行', value: '4459' },
        { title: 'TS', value: '4518' }, { title: '东方', value: '5077' },
        { title: '魔幻', value: '5806' }, { title: '奇幻', value: '5848' },
        { title: '节操', value: '6219' }, { title: '轻小说', value: '6316' },
        { title: '颜艺', value: '6437' }, { title: '搞笑', value: '7568' },
        { title: '仙侠', value: '7900' }, { title: '舰娘', value: '13627' },
        { title: '动画', value: '17192' }, { title: 'AA', value: '18522' },
        { title: '福瑞', value: '23323' }, { title: '生存', value: '23388' },
        { title: '日常', value: '30788' }, { title: '画集', value: '31137' },
        { title: '2025冬', value: '34093' }
    ],
    area: [
        { title: '全部', value: '0' }, { title: '日本', value: '2304' },
        { title: '韩国', value: '2305' }, { title: '欧美', value: '2306' },
        { title: '港台', value: '2307' }, { title: '内地', value: '2308' },
        { title: '其他', value: '8435' }
    ],
    progress: [
        { title: '全部', value: '0' }, { title: '连载中', value: '2309' },
        { title: '已完结', value: '2310' }, { title: '短篇', value: '29205' }
    ],
    reader: [
        { title: '全部', value: '0' }, { title: '少年漫画', value: '3262' },
        { title: '少女漫画', value: '3263' }, { title: '青年漫画', value: '3264' },
        { title: '女青漫画', value: '13626' }
    ],
    order: [
        { title: '更新', value: '1' }, { title: '人气', value: '2' }
    ]
};

// 解析 classifyList → { subject, reader, progress, area }
function parseClassifyFilters(body) {
    var result = { subject: [], reader: [], progress: [], area: [] };
    try {
        var arr = JSON.parse(body).data.classifyList || [];
        for (var i = 0; i < arr.length; i++) {
            var group = arr[i];
            var key = ZM_CLASSIFY_MAP[group.id];
            if (!key) continue;
            var list = group.list || [];
            for (var j = 0; j < list.length; j++) {
                var item = list[j];
                result[key].push({
                    title: String(item.tagName || '').trim(),
                    value: String(item.tagId)
                });
            }
        }
    } catch (e) { /* ignore */ }
    return result;
}

// 校验是否为可用分类数据
function isValidCategories(f) {
    return !!(f
        && f.subject && f.subject.length
        && f.area && f.area.length
        && f.progress && f.progress.length
        && f.reader && f.reader.length);
}

// 拉取 classify 接口并解析；失败返回 null
function fetchClassifyFilters() {
    var res = fetch('https://m.zaimanhua.com/api/app/v1/comic/filter/classify?_v=15', {
        headers: authHeaders()
    });
    if (res && res.status === 200 && res.body) {
        var filters = parseClassifyFilters(res.body);
        if (isValidCategories(filters)) return filters;
        log('[category] zaimanhua parse empty, check response structure');
    } else {
        log('[category] zaimanhua fetch failed status=' + (res ? res.status : 'null'));
    }
    return null;
}

// 自动更新分类并持久化（供 init 调用）；失败时保留上次数据
function updateCategories() {
    try {
        var filters = fetchClassifyFilters();
        if (!filters) {
            log('[category] zaimanhua update failed, keep stored categories');
            return false;
        }
        setSetting(CATEGORY_KEY, JSON.stringify(filters));
        var now = Math.floor(Date.now() / 1000);
        setSetting(CATEGORY_TIME_KEY, String(now));
        log('[category] zaimanhua stored subject=' + filters.subject.length
            + ' area=' + filters.area.length
            + ' progress=' + filters.progress.length
            + ' reader=' + filters.reader.length
            + ' updatedAt=' + now);
        return true;
    } catch (e) {
        log('[category] zaimanhua update error: ' + e);
        return false;
    }
}

// 读取持久化分类；无数据/损坏返回 null
function loadStoredCategories() {
    var raw = getSetting(CATEGORY_KEY, '');
    if (!raw) return null;
    try {
        var obj = JSON.parse(raw);
        if (isValidCategories(obj)) return obj;
    } catch (e) { /* ignore */ }
    return null;
}

var SOURCE = installSource(new (class extends MangaSource {
    constructor() {
        super({
            type: 12,
            title: '再漫画',
            baseUrl: 'https://m.zaimanhua.com',
            hosts: ['zaimanhua.com'],
            cidQuery: 'id'
        });
    }

    getSearchRequest(keyword, page) {
        if (page !== 1) return null;
        return {
            url: format('%s/app/v1/search/index?keyword=%s&source=0&page=1&size=24&platform=android&_v=%s&_c=%s',
                apiBaseUrl, encodeURIComponent(keyword), API_VERSION, API_CHANNEL),
            headers: authHeaders()
        };
    }

    parseSearch(html, page) {
        var list = [];
        try {
            var arr = JSON.parse(html).data.list;
            for (var i = 0; i < arr.length; i++) {
                var object = arr[i];
                list.push({
                    cid: String(object.id),
                    title: object.title,
                    cover: object.cover,
                    update: null,
                    author: object.authors
                });
            }
        } catch (e) { /* ignore */ }
        return list;
    }

    getUrl(cid) {
        return 'https://m.zaimanhua.com/pages/comic/detail?id=' + cid;
    }

    getInfoRequest(cid) {
        return {
            url: format('%s/app/v1/comic/detail/%s?_v=%s&platform=android&_c=%s', apiBaseUrl, cid, API_VERSION, API_CHANNEL),
            headers: authHeaders()
        };
    }

    parseInfo(html, cid) {
        try {
            var data = JSON.parse(html).data.data;
            var author = '';
            for (var j = 0; j < (data.authors || []).length; j++) {
                author += data.authors[j].tag_name;
                if (j < data.authors.length - 1) author += ',';
            }
            var types = data.types || [];
            var tags = [];
            for (var j = 0; j < types.length; j++) {
                tags.push(types[j].tag_name);
            }
            return {
                title: data.title,
                cover: data.cover,
                update: formatTimestamp(data.last_updatetime),
                author: author,
                intro: data.description,
                tags: tags,
                finish: isFinishText(html)
            };
        } catch (e) { /* ignore */ }
        return null;
    }

    parseChapter(html, comicJson) {
        var list = [];
        try {
            var json = JSON.parse(html);
            var data = json && json.data && json.data.data;
            if (!data) {
                log('[chapter] invalid response errno=' + (json ? json.errno : 'null') + ' errmsg=' + (json ? json.errmsg : ''));
                return list;
            }
            var groups = data.chapters || data.chapterList || [];

            // 部分漫画章节被隐藏，需改用 PC 接口获取完整章节列表
            if ((!groups || groups.length === 0) && data.isHideChapter === 1 && data.canRead === true && comicJson && comicJson.cid) {
                var pcRes = fetch(format('%s/api/v1/comic2/comic/detail?id=%s', pcBaseUrl, comicJson.cid), {
                    headers: authHeaders('pc')
                });
                log('[chapter] pc fallback status=' + (pcRes ? pcRes.status : 'null'));
                if (pcRes && pcRes.status === 200 && pcRes.body) {
                    try {
                        var pcJson = JSON.parse(pcRes.body);
                        var pcData = (pcJson && pcJson.data && pcJson.data.comicInfo) || (pcJson && pcJson.data && pcJson.data.data) || {};
                        groups = pcData.chapterList || pcData.chapters || [];
                    } catch (e) { /* ignore */ }
                }
            }

            for (var i = 0; i < groups.length; i++) {
                var tag = groups[i].title;
                var chapters = groups[i].data || [];
                for (var j = 0; j < chapters.length; j++) {
                    list.push({
                        title: String(chapters[j].chapter_title || ''),
                        path: String(chapters[j].chapter_id),
                        group: tag
                    });
                }
            }
            if (list.length === 0 && data.canRead === false) {
                log('[chapter] empty: login required');
                showToast('章节列表需要登录后查看，请先登录再漫画账号');
            }
            log('[chapter] parsed ' + list.length + ' chapters');
        } catch (e) {
            log('[chapter] parse error: ' + e + ' htmlLen=' + (html ? html.length : 0));
        }
        return list;
    }

    getImagesRequest(cid, path) {
        var url = format('%s/app/v1/comic/chapter/%s/%s?_v=%s', apiBaseUrl, cid, path, API_VERSION);
        var headers = authHeaders('h5');
        log('[images] req cid=' + cid + ' path=' + path + ' hasToken=' + (headers['authorization'] ? 'yes' : 'NO'));
        return {
            url: url,
            headers: headers
        };
    }

    parseImages(html) {
        var list = [];
        try {
            var json = JSON.parse(html);
            var data = json && json.data && json.data.data;
            if (!data) {
                log('[images] invalid response errno=' + (json ? json.errno : 'null') + ' errmsg=' + (json ? json.errmsg : ''));
                return list;
            }
            if (data.canRead === false) {
                log('[images] canRead=false, login or permission required');
                showToast('未登录或权限不足，无法查看章节图片');
                return list;
            }
            var array = (data.page_url_hd && data.page_url_hd.length) ? data.page_url_hd : (data.page_url || []);
            for (var i = 0; i < array.length; i++) {
                list.push({ url: array[i], lazy: false });
            }
            log('[images] parsed ' + list.length + ' urls, first=' + (list[0] ? list[0].url : 'none')
                + (list[0] ? ' jsonLen=' + html.length : ''));
        } catch (e) {
            log('[images] parse error: ' + e + ' jsonLen=' + (html ? html.length : 0));
        }
        return list;
    }

    getHeader() {
        var h = {
            Referer: 'https://manhua.zaimanhua.com/',
            'user-agent': 'Dalvik/2.1.0 (Linux; U; Android 12; SM-N9700 Build/SP1A.210812.016);'
        };
        var t = ensureToken();
        if (t) h['authorization'] = 'Bearer ' + t;
        return h;
    }

    getRegisterUrl() {
        return "https://m.zaimanhua.com/pages/user/user-register/user-register";
    }

    login(params) {
        var username = (params && (params.account || params.username)) || '';
        var password = (params && params.password) || '';
        log('[login] account=' + username + ' hasPassword=' + (password ? 'yes' : 'no'));
        if (!username || !password) return { success: false, message: '请输入账号和密码' };
        return doLogin(username, password);
    }

    getLoginState() {
        var o = readLogin();
        if (o && o.token && !tokenExpired(o.token)) return { loggedIn: true };
        return { loggedIn: false };
    }

    logout() {
        clearLogin();
    }

    getSettings() {
        return [
            { key: 'auto_sign', label: '自动签到', type: 'bool', default: 'false' },
            { key: 'sign_in', label: '签到', type: 'callback', buttonText: '立即签到' }
        ];
    }

    auto_sign() {
        var autoSign = getSetting('auto_sign', 'false');
        var enabled = (autoSign === true || autoSign === 'true' || autoSign === 1 || autoSign === '1');
        log('[auto_sign] auto_sign=' + String(autoSign) + ' enabled=' + enabled);
        if (!enabled) return { success: false, message: '未开启自动签到' };

        var token = ensureToken();
        if (!token) {
            log('[auto_sign] enabled but no login token, skip');
            return { success: false, message: '未登录' };
        }

        var todayKey = 'sign_' + (new Date().getFullYear()) + '-' + (new Date().getMonth() + 1) + '-' + (new Date().getDate());
        var signed = getState(todayKey);
        if (signed === '1' || signed === 'true' || signed === true) {
            log('[auto_sign] already signed today key=' + todayKey);
            return { success: false, message: '今日已签到' };
        }

        var result = this.onSettingsAction('sign_in');
        log('[auto_sign] result=' + (result ? JSON.stringify(result) : 'null'));
        return result || { success: false, message: '签到失败' };
    }

    init() {
        updateCategories();
        this.auto_sign();
    }

    onSettingsAction(key) {
        if (key === 'sign_in') {
            var token = ensureToken();
            if (!token) return { success: false, message: '请先登录' };
            log('[sign] token present len=' + token.length);
            var res = fetch('https://m.zaimanhua.com/lpi/v1/task/sign_in?_v=15', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer ' + token,
                    'Platform': 'h5',
                    'Origin': 'https://m.zaimanhua.com',
                    'Referer': 'https://m.zaimanhua.com/pages/signIn/index?from=app'
                }
            });
            log('[sign] http status=' + (res ? res.status : 'null')
                + ' body=' + ((res && res.body) ? res.body.slice(0, 200) : ''));
            if (res && res.status === 200) {
                var msg = '签到成功';
                if (res.body) {
                    try {
                        var j = JSON.parse(res.body);
                        if (j && j.msg) msg = String(j.msg);
                        else if (j && j.message) msg = String(j.message);
                        else if (j && j.data && j.data.msg) msg = String(j.data.msg);
                    } catch (e) { /* ignore */ }
                }
                var todayKey = 'sign_' + (new Date().getFullYear()) + '-' + (new Date().getMonth() + 1) + '-' + (new Date().getDate());
                setState(todayKey, '1');
                return { success: true, message: msg };
            }
            return { success: false, message: res && res.status ? ('签到失败(' + res.status + ')') : '网络错误' };
        }
        return { success: false, message: '未知操作' };
    }

    parseCategory(html, page) {
        var list = [];
        try {
            var comics = JSON.parse(html).data.comicList;
            for (var i = 0; i < comics.length; i++) {
                list.push({
                    cid: String(comics[i].id),
                    title: comics[i].name,
                    cover: comics[i].cover
                });
            }
        } catch (e) {
            return list;
        }
        return list;
    }

    getCategories() {
        // 优先使用 init() 自动更新并持久化的分类；失败时回退内置默认列表
        var stored = loadStoredCategories();
        var subject = (stored && stored.subject) || DEFAULT_CATEGORIES.subject;
        var area = (stored && stored.area) || DEFAULT_CATEGORIES.area;
        var progress = (stored && stored.progress) || DEFAULT_CATEGORIES.progress;
        var reader = (stored && stored.reader) || DEFAULT_CATEGORIES.reader;

        return {
            composite: true,
            pageSize: 20,
            format: apiBaseUrl + '/app/v1/comic/filter/list?page={page}&sortType={order}&theme={subject}&cate={reader}&status={progress}&zone={area}&size=20',
            subject: subject,
            area: area,
            progress: progress,
            reader: reader,
            order: DEFAULT_CATEGORIES.order
        };
    }
})());