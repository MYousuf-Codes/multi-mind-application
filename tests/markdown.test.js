/* Markdown and XSS regression tests.
 *
 * Run with: node tests/markdown.test.js
 * No browser required: frontend/js/markdown.js exports CommonJS in Node.
 */

'use strict';

const assert = require('node:assert/strict');
const markdown = require('../frontend/js/markdown.js');

let passed = 0;

function test(name, fn) {
    try {
        fn();
        passed += 1;
        console.log('ok - ' + name);
    } catch (error) {
        console.error('not ok - ' + name);
        throw error;
    }
}

test('escapes raw HTML tags', () => {
    const html = markdown.renderMarkdown('<img src=x onerror="alert(1)">');
    assert.ok(!html.includes('<img'));
    assert.ok(html.includes('&lt;img'));
    assert.ok(!html.includes('onerror="alert(1)"'));
});

test('escapes script tags and event handlers', () => {
    const html = markdown.renderMarkdown('<script>alert(1)</script>');
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
});

test('blocks javascript: markdown links', () => {
    const html = markdown.renderMarkdown('[click](javascript:alert(1))');
    assert.ok(!html.includes('href="javascript:'));
    assert.ok(!html.includes('<a '));
    assert.ok(html.includes('click'));
});

test('allows http and https links with safe rel', () => {
    const html = markdown.renderMarkdown('[docs](https://example.com/docs)');
    assert.ok(html.includes('<a href="https://example.com/docs"'));
    assert.ok(html.includes('rel="noopener noreferrer nofollow"'));
    assert.ok(html.includes('target="_blank"'));
});

test('escapes quotes inside link URLs', () => {
    const html = markdown.renderMarkdown('[x](https://example.com/"onmouseover=alert(1))');
    assert.ok(!html.includes('onmouseover=alert(1)">'));
    assert.ok(html.includes('&quot;'));
});

test('renders headings, lists, bold and code blocks', () => {
    const html = markdown.renderMarkdown(
        '## Heading\n\n- one\n- two\n\n**bold** and `code`\n\n```js\nconst x = 1;\n```'
    );
    assert.ok(html.includes('<h2>Heading</h2>'));
    assert.ok(html.includes('<ul><li>one</li><li>two</li></ul>'));
    assert.ok(html.includes('<strong>bold</strong>'));
    assert.ok(html.includes('<code class="inline-code">code</code>'));
    assert.ok(html.includes('<pre class="code-block" data-language="js">'));
});

test('keeps code block content escaped', () => {
    const html = markdown.renderMarkdown('```\n<script>alert(1)</script>\n```');
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
});

test('returns empty string for null input', () => {
    assert.equal(markdown.renderMarkdown(null), '');
    assert.equal(markdown.renderMarkdown(undefined), '');
});

test('isSafeHttpUrl only accepts http(s)', () => {
    assert.equal(markdown.isSafeHttpUrl('https://example.com'), true);
    assert.equal(markdown.isSafeHttpUrl('http://example.com'), true);
    assert.equal(markdown.isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(markdown.isSafeHttpUrl('data:text/html,<script>'), false);
    assert.equal(markdown.isSafeHttpUrl('//example.com'), false);
});

console.log('\n' + passed + ' markdown tests passed.');
