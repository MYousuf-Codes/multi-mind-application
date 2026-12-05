/* Safe Markdown rendering for MultiMind.
 *
 * All model and user content is HTML-escaped before any formatting is added.
 * Only a small, explicit subset of Markdown is supported. Links are limited to
 * http(s) and always receive rel="noopener noreferrer nofollow".
 *
 * The module works in the browser (window.MultiMindMarkdown) and in Node
 * (module.exports) so the escaping and link rules can be regression-tested.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.MultiMindMarkdown = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var ESCAPE_MAP = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    };

    var LINK_REL = 'target="_blank" rel="noopener noreferrer nofollow"';

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
            return ESCAPE_MAP[character];
        });
    }

    function isSafeHttpUrl(value) {
        if (!value) return false;
        // Require an explicit scheme so protocol-relative and relative URLs
        // cannot be silently resolved against the page origin.
        if (!/^https?:\/\//i.test(value)) return false;
        try {
            var parsed = new URL(value);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch (error) {
            return false;
        }
    }

    function buildAnchor(url, label) {
        // Both arguments come from text that has already been HTML-escaped.
        if (!isSafeHttpUrl(url)) {
            return label || url;
        }
        return '<a href="' + url + '" ' + LINK_REL + '>' + (label || url) + '</a>';
    }

    function inline(text, codeTokens) {
        var value = text;

        // Inline code is pulled out first so URLs and emphasis inside it stay literal.
        value = value.replace(/`([^`]+)`/g, function (match, code) {
            var token = '\u0000CODE' + codeTokens.length + '\u0000';
            codeTokens.push('<code class="inline-code">' + code + '</code>');
            return token;
        });

        // Markdown links: [label](https://example.com)
        value = value.replace(/\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, function (match, label, url) {
            var clean = cleanUrl(url);
            return isSafeHttpUrl(clean) ? buildAnchor(clean, label) : escapeHtml(label);
        });

        // Bold, then italics.
        value = value.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        value = value.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>');

        // Bare URLs.
        value = value.replace(/(https?:\/\/[^\s<>"'\u0000]+)/g, function (match, url) {
            var clean = cleanUrl(url);
            if (!isSafeHttpUrl(clean)) return match;
            return buildAnchor(clean, clean);
        });

        // Restore inline code.
        value = value.replace(/\u0000CODE(\d+)\u0000/g, function (match, index) {
            return codeTokens[Number(index)] || '';
        });

        return value;
    }

    function cleanUrl(url) {
        return String(url).replace(/[.,:;!?]+$/, '');
    }

    function renderMarkdown(source) {
        if (source == null) return '';

        var escaped = escapeHtml(source);
        var codeBlocks = [];

        escaped = escaped.replace(/```([A-Za-z0-9_+-]*)\n?([\s\S]*?)```/g, function (match, language, code) {
            var languageLabel = language ? escapeHtml(language) : 'code';
            var token = '\u0000BLOCK' + codeBlocks.length + '\u0000';
            codeBlocks.push(
                '<pre class="code-block" data-language="' + languageLabel + '"><code>' +
                code.replace(/^\n+|\n+$/g, '') +
                '</code></pre>'
            );
            return token;
        });

        var lines = escaped.split(/\r?\n/);
        var html = [];
        var paragraph = [];
        var listType = null;
        var listItems = [];
        var codeTokens = [];

        function flushParagraph() {
            if (paragraph.length) {
                html.push('<p>' + inline(paragraph.join(' '), codeTokens) + '</p>');
                paragraph = [];
            }
        }

        function flushList() {
            if (listType && listItems.length) {
                html.push('<' + listType + '>' + listItems.join('') + '</' + listType + '>');
            }
            listType = null;
            listItems = [];
        }

        function flushAll() {
            flushParagraph();
            flushList();
        }

        lines.forEach(function (rawLine) {
            var line = rawLine.trim();

            if (!line) {
                flushAll();
                return;
            }

            if (/^\u0000BLOCK\d+\u0000$/.test(line)) {
                flushAll();
                html.push(line);
                return;
            }

            var heading = line.match(/^(#{1,3})\s+(.+)$/);
            if (heading) {
                flushAll();
                var level = heading[1].length;
                html.push('<h' + level + '>' + inline(heading[2], codeTokens) + '</h' + level + '>');
                return;
            }

            var unordered = line.match(/^[-*]\s+(.+)$/);
            if (unordered) {
                flushParagraph();
                if (listType !== 'ul') {
                    flushList();
                    listType = 'ul';
                }
                listItems.push('<li>' + inline(unordered[1], codeTokens) + '</li>');
                return;
            }

            var ordered = line.match(/^\d+\.\s+(.+)$/);
            if (ordered) {
                flushParagraph();
                if (listType !== 'ol') {
                    flushList();
                    listType = 'ol';
                }
                listItems.push('<li>' + inline(ordered[1], codeTokens) + '</li>');
                return;
            }

            flushList();
            paragraph.push(line);
        });

        flushAll();

        var output = html.join('');
        output = output.replace(/\u0000BLOCK(\d+)\u0000/g, function (match, index) {
            return codeBlocks[Number(index)] || '';
        });

        return output;
    }

    return {
        escapeHtml: escapeHtml,
        isSafeHttpUrl: isSafeHttpUrl,
        renderMarkdown: renderMarkdown
    };
});
