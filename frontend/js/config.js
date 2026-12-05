/* MultiMind frontend configuration.
 *
 * One source of truth for the API base and for the models that are actually
 * configured on the server. No production URL and no localhost URL is baked
 * into the application: the default is the same-origin /api prefix.
 *
 * Optional override (useful for split-origin development):
 *   localStorage.setItem('multimind_api_base', '<origin>/api')
 * or append ?apiBase=... to the page URL.
 */
(function (global) {
    'use strict';

    var params = new URLSearchParams(global.location.search);
    var override =
        params.get('apiBase') ||
        global.MULTIMIND_API_BASE ||
        global.localStorage.getItem('multimind_api_base');

    var apiBase = override && String(override).trim()
        ? String(override).trim().replace(/\/+$/, '')
        : '/api';

    var modelOrder = ['gemini', 'deepseek', 'gptoss', 'llama'];

    var modelList = [
        {
            key: 'gemini',
            name: 'Gemini',
            shortName: 'Gemini',
            provider: 'Google',
            model: 'gemini-2.0-flash',
            monogram: 'G',
            accent: '#0066ff'
        },
        {
            key: 'deepseek',
            name: 'DeepSeek',
            shortName: 'DeepSeek',
            provider: 'DeepSeek · OpenRouter',
            model: 'deepseek/deepseek-chat:free',
            monogram: 'D',
            accent: '#2563eb'
        },
        {
            key: 'gptoss',
            name: 'GPT-OSS',
            shortName: 'GPT-OSS',
            provider: 'OpenAI · OpenRouter',
            model: 'openai/gpt-oss-20b:free',
            monogram: 'O',
            accent: '#0ea5e9'
        },
        {
            key: 'llama',
            name: 'Llama',
            shortName: 'Llama',
            provider: 'Meta · OpenRouter',
            model: 'meta-llama/llama-3.1-405b:free',
            monogram: 'L',
            accent: '#0891b2'
        }
    ];

    var models = {};
    modelList.forEach(function (model) {
        models[model.key] = model;
    });

    global.MultiMindConfig = {
        apiBase: apiBase,
        modelOrder: modelOrder,
        modelList: modelList,
        models: models,
        endpoint: function (path) {
            return apiBase + path;
        }
    };
})(window);
