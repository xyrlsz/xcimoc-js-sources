function getValFromRegex(html, keyword, searchfor) {
    var m = new RegExp('var\\s+' + keyword + '\\s*=\\s*' + searchfor + '\\s*;').exec(html);
    return m ? m[1] : null;
}

var baseUrl = 'https://www.mangabz.com';

var SOURCE = installSource(new (class extends MangaSource {
    constructor() {
        super({
            type: 82,
            title: 'MangaBZ',
            baseUrl: baseUrl + '/',
            hosts: ['www.mangabz.com'],
            cidRegex: '([0-9]+bz)'
        });
    }

    getSearchRequest(keyword, page) {
        return { url: baseUrl + '/search?title=' + encodeURIComponent(keyword) + '&page=' + page };
    }

    parseSearch(html, page) {
        var list = [];
        var body = DOM(html);
        var nodes = body.select('.manga-item');
        for (var i = 0; i < nodes.length; i++) {
            var node = nodes[i];
            var subtitles = node.select('.manga-item-subtitle');
            list.push({
                cid: (node.attr('href') || '').trim().replace(/\//g, ''),
                title: node.text('.manga-item-title'),
                cover: node.attr('.manga-item-cover', 'src'),
                update: '',
                author: subtitles.length ? subtitles[0].text().replace(/^作者[:：]\s*/, '') : ''
            });
        }
        return list;
    }

    getUrl(cid) {
        return baseUrl + '/' + cid + '/';
    }

    getInfoRequest(cid) {
        return { url: baseUrl + '/' + cid + '/' };
    }

    parseInfo(html, cid) {
        var body = DOM(html);
        return {
            title: body.text('.detail-main-title'),
            cover: body.src('.detail-bar-img'),
            update: body.text('.detail-list-item a'),
            author: body.text('.detail-main-subtitle a'),
            intro: body.text('.detail-main-content'),
            finish: false // 原 Java isFinish(".detail-list-form-title") 恒为 false
        };
    }

    parseChapter(html) {
        var list = [];
        var body = DOM(html);
        var nodes = body.select('.detail-list-item > a');
        if (!nodes.length) nodes = body.select('#chapterlistload > a');
        for (var i = 0; i < nodes.length; i++) {
            var title = nodes[i].attr('title');
            if (!title) title = nodes[i].text();
            list.push({
                title: title,
                path: (nodes[i].href() || '').trim().replace(/\//g, '')
            });
        }
        return list;
    }

    getImagesRequest(cid, path) {
        return { url: baseUrl + '/' + path + '/' };
    }

    parseImages(html, chapterJson) {
        var list = [];
        var chapter = chapterJson;
        if (typeof chapter === 'string') {
            try { chapter = JSON.parse(chapter) || {}; } catch (e) { chapter = {}; }
        }
        chapter = chapter || {};

        var script = match('eval\\(function\\(p,a,c,k,e,d\\)[\\s\\S]*?0,\\{\\}\\)\\)', html, 0);
        if (script) {
            var images = evalDecryptVar(script, 'newImgs');
            if (images) {
                var urls = String(images).split(',');
                for (var j = 0; j < urls.length; j++) {
                    if (/^https?:\/\//.test(urls[j])) {
                        list.push({ url: urls[j], lazy: false });
                    }
                }
                if (list.length) return list;
            }
        }

        try {
            var mid = getValFromRegex(html, 'MANGABZ_MID', '(\\w+)');
            var cid = getValFromRegex(html, 'MANGABZ_CID', '(\\w+)');
            var sign = getValFromRegex(html, 'MANGABZ_VIEWSIGN', '"(\\w+)"');
            var pageCount = parseInt(getValFromRegex(html, 'MANGABZ_IMAGE_COUNT', '(\\d+)'), 10);
            var path = chapter.path || '';
            for (var i = 1; i <= pageCount; i++) {
                var url = baseUrl + '/' + path + '/chapterimage.ashx?cid=' + cid +
                    '&page=' + i + '&key=&_cid=' + cid + '&_mid=' + mid +
                    '&_sign=' + sign + '&_dt=';
                list.push({ url: url, lazy: true });
            }
        } catch (e) {
            // ignore
        }
        return list;
    }

    getLazyRequest(url) {
        var d = new Date();
        function p(n) { return n < 10 ? '0' + n : '' + n; }
        var dateStr = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
            '+' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
        var path = match('mangabz\\.com/([^/]+)/chapterimage', url, 1);
        return {
            url: url + dateStr,
            headers: {
                Referer: baseUrl + '/' + (path ? path : '') + '/',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36'
            }
        };
    }

    parseLazy(html, url) {
        var image = String(evalDecrypt(html)).split(',')[0];
        return image;
    }

    getCheckRequest(cid) {
        return this.getInfoRequest(cid);
    }

    parseCheck(html) {
        return match('(..月..號 | ....-..-..)', DOM(html).text('.detail-list-form-title'), 1);
    }

    getHeader() {
        return { Referer: baseUrl + '/' };
    }
})());
