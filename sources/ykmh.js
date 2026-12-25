const baseUrl = 'https://m.ykmh.net';
const apiUrl = 'https://api.ykmh.net';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
// 对齐 Java 源 YKMH.imgBaseUrl：图片相对路径拼接的固定兜底域名
const imgBaseUrl = 'https://fm.haotuyk.top';

function extractDomainFromPageImage(html) {
    var m = /var pageImage\s*=\s*"([^"]+)"/.exec(html);
    if (m) {
        try {
            var u = new URL(m[1]);
            return u.protocol + '//' + u.host;
        } catch (e) { /* ignore */ }
    }
    return null;
}

function resolveUrl(baseDomain, url) {
    if (!baseDomain) return url;
    if (url.indexOf('http://') === 0 || url.indexOf('https://') === 0 || url.indexOf('//') === 0) {
        return url;
    }
    return url.indexOf('/') === 0 ? baseDomain + url : baseDomain + '/' + url;
}

function secureImageUrl(url) {
    return url.indexOf('http://') === 0 ? 'https://' + url.substring(7) : url;
}

var SOURCE = installSource(new (class extends MangaSource {
    constructor() {
        super({
            type: 91,
            title: '优酷漫画',
            baseUrl: baseUrl,
            hosts: ['www.ykmh.net', 'm.ykmh.net'],
            cidRegex: '/manhua/([^/]+)',
            defaultEnable: false,
            webConfig: {
                search: { useWebParser: false },
                info: { useWebParser: true, autoScroll: false, interactiveChallenge: true },
                chapter: { useWebParser: true, autoScroll: false, interactiveChallenge: true },
                images: { useWebParser: true, autoScroll: false, interactiveChallenge: true }
            }
        });
    }

    getSearchRequest(keyword, page) {
        return {
            url: apiUrl + '/comic/search?page=' + page,
            method: 'POST',
            body: 'keywords=' + encodeURIComponent(keyword),
            contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
            headers: {
                accept: 'application/json, text/javascript, */*; q=0.01',
                origin: baseUrl,
                referer: baseUrl + '/',
                'user-agent': UA,
                'x-requested-with': 'XMLHttpRequest'
            }
        };
    }

    parseSearch(html, page) {
        log('[ykmh] parseSearch page=' + page + ' htmlLen=' + (html ? html.length : 0));
        var list = [];
        var items = JSON.parse(html).items || [];
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            list.push({
                cid: item.slug,
                title: item.name || item.title,
                cover: item.coverUrl,
                update: item.last_chapter_name || '',
                author: item.author || ''
            });
        }
        log('[ykmh] parseSearch page=' + page + ' items=' + items.length + ' list=' + list.length);
        return list;
    }

    getUrl(cid) {
        var url = baseUrl + '/manhua/' + cid + '/';
        log('[ykmh] getUrl cid=' + cid + ' url=' + url);
        return url;
    }

    getInfoRequest(cid) {
        var url = this.getUrl(cid);
        log('[ykmh] getInfoRequest cid=' + cid);
        return {
            url: url,
            headers: { referer: baseUrl + '/', 'user-agent': UA }
        };
    }

    parseInfo(html, cid) {
        log('[ykmh] parseInfo cid=' + cid + ' htmlLen=' + (html ? html.length : 0));
        var body = DOM(html);
        var mobileAttributes = body.select('.Introduct_Sub .txtItme');
        var mobileChapters = body.select('.comic-chapters .Drama > li > a');
        var attributes = body.select('.comic_deCon_liO > li');
        var desktopChapters = body.select('.zj_list_con > ul > li > a');
        log('[ykmh] parseInfo selectors mobileAttrs=' + mobileAttributes.length
            + ' mobileChapters=' + mobileChapters.length
            + ' desktopAttrs=' + attributes.length
            + ' desktopChapters=' + desktopChapters.length);
        var authorText = mobileAttributes.length
            ? mobileAttributes[0].text()
            : (attributes.length ? attributes[0].text() : '');
        var statusText = mobileAttributes.length
            ? body.text('.Introduct_Sub')
            : (attributes.length > 1 ? attributes[1].text() : '');
        var info = {
            title: body.text('#comicName') || body.text('.comic_deCon > h1'),
            cover: body.src('#Cover mip-img') || body.src('.comic_i_img > img'),
            update: mobileChapters.length
                ? mobileChapters[0].text().trim()
                : (desktopChapters.length ? desktopChapters[desktopChapters.length - 1].text().trim() : ''),
            author: authorText.replace(/^作者[:：]\s*/, '').trim(),
            intro: (body.text('#full-des') || body.text('#des-full') || body.text('#des-simple') || '').replace('展开', ''),
            finish: statusText.indexOf('完结') >= 0
        };
        log('[ykmh] parseInfo result title=' + (info.title || '')
            + ' hasCover=' + !!info.cover
            + ' update=' + (info.update || ''));
        return info;
    }

    parseChapter(html, comicJson) {
        var list = [];
        var body = DOM(html);
        var types = body.select('div.comic-chapters > div > div > span.Title');
        var groups = body.select('div.chapter-body');
        for (var j = 0; j < groups.length; j++) {
            var group = groups[j];
            var nodes = group.select('div.chapter-warp ul.Drama > li > a');
            var type = j < types.length ? types[j].text().trim() : '';
            for (var i = 0; i < nodes.length; i++) {
                var href = nodes[i].href() || '';
                list.push({
                    title: nodes[i].text().trim(),
                    path: href.replace(/^https?:\/\/[^/]+\/?/, '').replace(/^\//, ''),
                    group: type
                });
            }
        }
        if (list.length) {
            log('[ykmh] parseChapter mobile groups=' + groups.length + ' chapters=' + list.length);
            return list;
        }

        var desktopNodes = body.select('.zj_list_con > ul > li > a');
        for (var k = 0; k < desktopNodes.length; k++) {
            var desktopHref = desktopNodes[k].href() || '';
            list.push({
                title: desktopNodes[k].text().trim(),
                path: desktopHref.replace(/^https?:\/\/[^/]+\/?/, '').replace(/^\//, '')
            });
        }
        log('[ykmh] parseChapter desktop nodes=' + desktopNodes.length + ' chapters=' + list.length);
        return list;
    }

    getImagesRequest(cid, path) {
        return {
            url: baseUrl + '/' + path.replace(/^\//, ''),
            headers: { referer: baseUrl + '/', 'user-agent': UA }
        };
    }

    parseImages(html, chapter) {
        var list = [];
        // 对齐 Java 源 YKMH.parseImages：优先从 pageImage 动态提取域名，
        // 失败时回退固定 imgBaseUrl，保证相对路径图片 URL 始终能拼完整
        var baseDomain = extractDomainFromPageImage(html) || imgBaseUrl;
        var chapterPath = chapter && chapter.path ? String(chapter.path).replace(/^\/+/, '') : '';
        var chapterUrl = chapterPath ? baseUrl + '/' + chapterPath : '';
        var m = /var chapterImages\s*=\s*(\[[\s\S]*?]);/.exec(html);
        if (!m) return list;
        try {
            var array = JSON.parse(m[1]);
            for (var i = 0; i < array.length; i++) {
                var url = String(array[i]);
                var fullUrl = url.indexOf('http') === 0
                    ? secureImageUrl(url)
                    : resolveUrl(baseDomain, url);
                var lazyUrl = chapterUrl
                    ? chapterUrl + (chapterUrl.indexOf('?') >= 0 ? '&' : '?') + 'p=' + (i + 1)
                    : fullUrl;
                list.push({ url: lazyUrl, lazy: !!chapterUrl });
            }
        } catch (e) {
            // ignore
        }
        return list;
    }

    getLazyRequest(url) {
        return {
            url: url,
            headers: { referer: baseUrl + '/', 'user-agent': UA }
        };
    }

    parseLazy(html, url) {
        var page = /[?&]p=(\d+)/.exec(url);
        var m = /var chapterImages\s*=\s*(\[[\s\S]*?]);/.exec(html);
        if (!page || !m) return null;
        try {
            var array = JSON.parse(m[1]);
            var index = parseInt(page[1], 10) - 1;
            if (index < 0 || index >= array.length) return null;
            var imageUrl = String(array[index]);
            if (imageUrl.indexOf('http') === 0) return secureImageUrl(imageUrl);
            var baseDomain = extractDomainFromPageImage(html) || imgBaseUrl;
            return resolveUrl(baseDomain, imageUrl);
        } catch (e) {
            return null;
        }
    }

    getHeader() {
        return { Referer: baseUrl + '/', 'user-agent': UA };
    }
})());
