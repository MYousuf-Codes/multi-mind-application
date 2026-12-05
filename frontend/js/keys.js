/* MultiMind — Bring your own keys.
 *
 * Vanilla JS, no build step. State lives in memory only: keys are never
 * written to localStorage, sessionStorage, or cookies, and disappear when the
 * page is refreshed or closed.
 *
 * Keys are sent once per request to the MultiMind server, which uses them for
 * that single call and then discards them. Every model reports independently
 * so a bad key, wrong model name, rate limit, or timeout is shown in its own
 * panel with a retry action.
 */

(function () {
    'use strict';

    var MARKDOWN = window.MultiMindMarkdown;
    var API_BASE = '/api/byok';
    var MAX_MODELS = 8;

    var FALLBACK_PRESETS = [
        { key: 'openrouter', label: 'OpenRouter', base_url: 'https://openrouter.ai/api/v1' },
        { key: 'google', label: 'Google AI Studio', base_url: 'https://generativelanguage.googleapis.com/v1beta/openai/' },
        { key: 'openai', label: 'OpenAI', base_url: 'https://api.openai.com/v1' },
        { key: 'anthropic', label: 'Anthropic', base_url: 'https://api.anthropic.com/v1' },
        { key: 'deepseek', label: 'DeepSeek', base_url: 'https://api.deepseek.com/v1' },
        { key: 'groq', label: 'Groq', base_url: 'https://api.groq.com/openai/v1' },
        { key: 'together', label: 'Together', base_url: 'https://api.together.xyz/v1' }
    ];

    var PROVIDER_MARKS = {
        google: { mark: 'mark-gemini', brand: '#4285F4', soft: '#eef4ff' },
        openai: { mark: 'mark-gptoss', brand: '#10A37F', soft: '#eafaf4' },
        anthropic: { mark: 'mark-claude', brand: '#D97757', soft: '#fdf1ec' },
        deepseek: { mark: 'mark-deepseek', brand: '#4D6BFE', soft: '#eef1ff' }
    };

    var MODEL_SUGGESTIONS = {
        openrouter: [
            'openai/gpt-4o-mini',
            'anthropic/claude-3.5-sonnet',
            'google/gemini-2.0-flash-001',
            'meta-llama/llama-4-maverick:free',
            'deepseek/deepseek-chat-v3.1:free'
        ],
        google: ['gemini-2.0-flash', 'gemini-1.5-pro', 'gemini-1.5-flash'],
        openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
        anthropic: ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022'],
        deepseek: ['deepseek-chat', 'deepseek-reasoner'],
        groq: ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768'],
        together: ['meta-llama/Llama-3.3-70B-Instruct-Turbo'],
        custom: []
    };

    var state = {
        connections: [],
        models: [],
        presets: FALLBACK_PRESETS.slice(),
        results: {},
        busy: false
    };

    var counter = 0;
    var elements = {};

    function uid(prefix) {
        counter += 1;
        return prefix + '_' + Date.now() + '_' + counter;
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function svgUse(id, className) {
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        if (className) svg.setAttribute('class', className);
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', '#' + id);
        svg.appendChild(use);
        return svg;
    }

    function iconButton(label, iconId, className) {
        var button = el('button', 'icon-button ' + (className || ''));
        button.type = 'button';
        button.setAttribute('aria-label', label);
        button.title = label;
        button.appendChild(svgUse(iconId, 'icon'));
        return button;
    }

    function providerLabel(key) {
        for (var i = 0; i < state.presets.length; i += 1) {
            if (state.presets[i].key === key) return state.presets[i].label;
        }
        return key === 'custom' ? 'Custom provider' : key;
    }

    function getConnection(id) {
        for (var i = 0; i < state.connections.length; i += 1) {
            if (state.connections[i].id === id) return state.connections[i];
        }
        return null;
    }

    function getModel(id) {
        for (var i = 0; i < state.models.length; i += 1) {
            if (state.models[i].id === id) return state.models[i];
        }
        return null;
    }

    /* ----------------------------- state setup ---------------------------- */

    function makeConnection(provider) {
        return {
            id: uid('conn'),
            provider: provider || 'openrouter',
            apiKey: '',
            baseUrl: ''
        };
    }

    function makeModel(connectionId) {
        var fallback = state.connections.length ? state.connections[0].id : null;
        return {
            id: uid('model'),
            connectionId: connectionId || fallback,
            modelId: ''
        };
    }

    function ensureDefaults() {
        if (!state.connections.length) {
            state.connections.push(makeConnection('openrouter'));
        }
        if (!state.models.length) {
            state.models.push(makeModel(state.connections[0].id));
        }
    }

    function addConnection() {
        state.connections.push(makeConnection('openrouter'));
        renderConnections();
        renderModels();
        updateTargetCount();
    }

    function removeConnection(id) {
        state.connections = state.connections.filter(function (item) {
            return item.id !== id;
        });
        if (!state.connections.length) {
            state.connections.push(makeConnection('openrouter'));
        }
        var fallback = state.connections[0].id;
        state.models.forEach(function (model) {
            if (!getConnection(model.connectionId)) model.connectionId = fallback;
        });
        renderConnections();
        renderModels();
        updateTargetCount();
    }

    function addModel() {
        if (state.models.length >= MAX_MODELS) {
            notify('You can compare up to ' + MAX_MODELS + ' models at once.', 'warning');
            return;
        }
        var connectionId = state.connections.length ? state.connections[0].id : null;
        state.models.push(makeModel(connectionId));
        renderModels();
        updateTargetCount();
    }

    function removeModel(id) {
        state.models = state.models.filter(function (item) {
            return item.id !== id;
        });
        delete state.results[id];
        renderModels();
        renderResults();
        updateTargetCount();
    }

    /* ----------------------------- rendering ------------------------------ */

    function renderConnections() {
        var container = elements.connectionList;
        container.textContent = '';

        state.connections.forEach(function (connection, index) {
            var card = el('div', 'connection-card');
            card.dataset.id = connection.id;

            var top = el('div', 'connection-top');
            top.appendChild(el('span', 'connection-index', 'Connection ' + (index + 1)));
            var remove = iconButton('Remove connection', 'i-trash', 'connection-remove');
            remove.addEventListener('click', function () {
                removeConnection(connection.id);
            });
            top.appendChild(remove);
            card.appendChild(top);

            var grid = el('div', 'field-grid');

            var providerField = el('label', 'field');
            providerField.appendChild(el('span', null, 'Provider'));
            var providerSelect = el('select');
            providerSelect.className = 'connection-provider';
            providerSelect.setAttribute('aria-label', 'Provider for connection ' + (index + 1));
            state.presets.forEach(function (preset) {
                var option = el('option', null, preset.label);
                option.value = preset.key;
                providerSelect.appendChild(option);
            });
            var customOption = el('option', null, 'Custom (OpenAI-compatible)');
            customOption.value = 'custom';
            providerSelect.appendChild(customOption);
            providerSelect.value = connection.provider;
            providerField.appendChild(providerSelect);

            var keyField = el('label', 'field');
            keyField.appendChild(el('span', null, 'API key'));
            var keyWrap = el('span', 'key-wrap');
            var keyInput = el('input');
            keyInput.type = 'password';
            keyInput.className = 'connection-key';
            keyInput.autocomplete = 'off';
            keyInput.spellcheck = false;
            keyInput.placeholder = 'Paste your provider key';
            keyInput.setAttribute('aria-label', 'API key for connection ' + (index + 1));
            keyInput.value = connection.apiKey;
            var toggle = el('button', 'key-toggle', 'Show');
            toggle.type = 'button';
            toggle.setAttribute('aria-label', 'Show or hide API key');
            toggle.addEventListener('click', function () {
                var hidden = keyInput.type === 'password';
                keyInput.type = hidden ? 'text' : 'password';
                toggle.textContent = hidden ? 'Hide' : 'Show';
            });
            keyWrap.appendChild(keyInput);
            keyWrap.appendChild(toggle);
            keyField.appendChild(keyWrap);

            grid.appendChild(providerField);
            grid.appendChild(keyField);
            card.appendChild(grid);

            var customField = el('label', 'field connection-custom');
            customField.appendChild(el('span', null, 'Base URL'));
            var baseInput = el('input');
            baseInput.type = 'url';
            baseInput.className = 'connection-base';
            baseInput.placeholder = 'https://api.example.com/v1';
            baseInput.setAttribute('aria-label', 'Base URL for custom provider');
            baseInput.value = connection.baseUrl;
            customField.appendChild(baseInput);
            customField.hidden = connection.provider !== 'custom';
            card.appendChild(customField);

            providerSelect.addEventListener('change', function () {
                connection.provider = providerSelect.value;
                customField.hidden = connection.provider !== 'custom';
                renderModels();
                updateTargetCount();
            });

            keyInput.addEventListener('input', function () {
                connection.apiKey = keyInput.value;
                updateTargetCount();
            });

            baseInput.addEventListener('input', function () {
                connection.baseUrl = baseInput.value;
            });

            container.appendChild(card);
        });
    }

    function renderModels() {
        var container = elements.modelList;
        container.textContent = '';

        if (!state.connections.length) {
            container.appendChild(el('p', 'workbench-hint', 'Add a connection first.'));
            return;
        }

        state.models.forEach(function (model, index) {
            var card = el('div', 'model-card');
            card.dataset.id = model.id;

            var top = el('div', 'model-top');
            top.appendChild(el('span', 'model-index', 'Model ' + (index + 1)));
            var remove = iconButton('Remove model', 'i-trash', 'model-remove');
            remove.addEventListener('click', function () {
                removeModel(model.id);
            });
            top.appendChild(remove);
            card.appendChild(top);

            var grid = el('div', 'field-grid');

            var connectionField = el('label', 'field');
            connectionField.appendChild(el('span', null, 'Connection'));
            var connectionSelect = el('select');
            connectionSelect.className = 'model-connection';
            connectionSelect.setAttribute('aria-label', 'Connection for model ' + (index + 1));
            state.connections.forEach(function (connection, connectionIndex) {
                var option = el(
                    'option',
                    null,
                    providerLabel(connection.provider) + ' #' + (connectionIndex + 1)
                );
                option.value = connection.id;
                connectionSelect.appendChild(option);
            });
            connectionSelect.value = model.connectionId;
            connectionField.appendChild(connectionSelect);

            var modelField = el('label', 'field');
            modelField.appendChild(el('span', null, 'Model identifier'));
            var modelInput = el('input');
            modelInput.type = 'text';
            modelInput.className = 'model-id';
            modelInput.autocomplete = 'off';
            modelInput.spellcheck = false;
            modelInput.placeholder = 'e.g. gpt-4o-mini';
            modelInput.setAttribute('aria-label', 'Model identifier for model ' + (index + 1));
            modelInput.value = model.modelId;

            var datalist = el('datalist');
            datalist.id = 'suggest_' + model.id;
            var suggestions = MODEL_SUGGESTIONS[model.connectionId ? (getConnection(model.connectionId) || {}).provider : ''] || [];
            suggestions.forEach(function (value) {
                var option = el('option');
                option.value = value;
                datalist.appendChild(option);
            });
            modelInput.setAttribute('list', datalist.id);

            modelField.appendChild(modelInput);
            modelField.appendChild(datalist);

            grid.appendChild(connectionField);
            grid.appendChild(modelField);
            card.appendChild(grid);

            connectionSelect.addEventListener('change', function () {
                model.connectionId = connectionSelect.value;
                var provider = (getConnection(model.connectionId) || {}).provider;
                var next = MODEL_SUGGESTIONS[provider] || [];
                datalist.textContent = '';
                next.forEach(function (value) {
                    var option = el('option');
                    option.value = value;
                    datalist.appendChild(option);
                });
                updateTargetCount();
            });

            modelInput.addEventListener('input', function () {
                model.modelId = modelInput.value;
                updateTargetCount();
            });

            container.appendChild(card);
        });
    }

    function updateTargetCount() {
        var ready = state.models.filter(function (model) {
            var connection = getConnection(model.connectionId);
            return connection && connection.apiKey.trim() && model.modelId.trim();
        }).length;

        elements.targetCount.textContent = ready + (ready === 1 ? ' model ready' : ' models ready');
    }

    /* ----------------------------- results -------------------------------- */

    function resultMarkup(result) {
        var provider = result.provider || '';
        var model = result.model || '—';
        var mark = PROVIDER_MARKS[provider];
        var status = result.status || 'error';
        var card = el('article', 'result-card is-' + status);

        var head = el('header', 'result-head');
        var markWrap = el('span', 'result-mark');
        if (mark) {
            markWrap.style.setProperty('--brand', mark.brand);
            markWrap.style.setProperty('--brand-soft', mark.soft);
            markWrap.appendChild(svgUse(mark.mark));
        } else {
            markWrap.appendChild(svgUse('i-key', 'icon'));
        }
        head.appendChild(markWrap);

        var identity = el('div', 'result-identity');
        identity.appendChild(el('strong', null, model));
        identity.appendChild(el('small', null, providerLabel(provider) || provider));
        head.appendChild(identity);

        var stateLabel = status === 'loading' ? 'Thinking'
            : status === 'ok' ? 'Done'
            : 'Error';
        head.appendChild(el('span', 'result-state', stateLabel));
        card.appendChild(head);

        var body = el('div', 'result-body');
        if (status === 'loading') {
            var dots = el('span', 'typing-indicator');
            dots.appendChild(el('span'));
            dots.appendChild(el('span'));
            dots.appendChild(el('span'));
            body.appendChild(dots);
        } else if (status === 'ok') {
            if (MARKDOWN && result.text) {
                body.innerHTML = MARKDOWN.renderMarkdown(result.text);
            } else {
                body.textContent = result.text || '';
            }
        } else {
            var errorBox = el('div', 'result-error');
            errorBox.appendChild(el('span', null, result.error || 'This model could not complete the request.'));
            if (result.code) errorBox.appendChild(el('code', null, result.code));
            body.appendChild(errorBox);
        }
        card.appendChild(body);

        var foot = el('footer', 'result-foot');
        if (status !== 'loading') {
            var retry = el('button', 'message-retry', 'Retry');
            retry.type = 'button';
            retry.addEventListener('click', function () {
                retryModel(card.dataset.id);
            });
            foot.appendChild(retry);
        } else {
            foot.appendChild(el('span', null, 'Waiting for provider'));
        }
        card.appendChild(foot);

        return card;
    }

    function renderResults() {
        var container = elements.byokResults;
        container.textContent = '';

        if (!state.models.length) {
            container.appendChild(el('p', 'results-empty', 'Add a model above to see its answer here.'));
            updateStatus();
            return;
        }

        state.models.forEach(function (model) {
            var connection = getConnection(model.connectionId);
            var fallback = {
                status: 'error',
                model: model.modelId || '—',
                provider: connection ? connection.provider : '',
                error: 'This model is not ready yet. Add a key and model identifier.',
                code: 'not_ready'
            };
            var result = state.results[model.id] || fallback;
            var card = resultMarkup(result);
            card.dataset.id = model.id;
            container.appendChild(card);
        });

        updateStatus();
    }

    function updateStatus() {
        var total = state.models.length;
        var done = Object.keys(state.results).filter(function (id) {
            return state.results[id] && state.results[id].status !== 'loading';
        }).length;
        var ok = Object.keys(state.results).filter(function (id) {
            return state.results[id] && state.results[id].status === 'ok';
        }).length;

        elements.byokStatus.classList.remove('is-busy', 'is-error');

        if (state.busy) {
            elements.byokStatus.textContent = 'Comparing…';
            elements.byokStatus.classList.add('is-busy');
        } else if (!total) {
            elements.byokStatus.textContent = 'Waiting for a prompt';
        } else if (done === 0) {
            elements.byokStatus.textContent = 'Waiting for a prompt';
        } else if (ok === total) {
            elements.byokStatus.textContent = 'All ' + total + ' responded';
        } else if (ok > 0) {
            elements.byokStatus.textContent = ok + ' of ' + total + ' responded';
        } else {
            elements.byokStatus.textContent = 'No responses — check the errors below';
            elements.byokStatus.classList.add('is-error');
        }
    }

    /* ----------------------------- requests ------------------------------- */

    function buildPlan() {
        return state.models.map(function (model) {
            var connection = getConnection(model.connectionId);
            var entry = {
                id: model.id,
                model: model.modelId.trim(),
                provider: connection ? connection.provider : '',
                pending: false,
                target: null
            };

            if (!connection) {
                entry.error = 'This model has no connection. Add one first.';
                entry.code = 'no_connection';
            } else if (!connection.apiKey.trim()) {
                entry.error = 'Add an API key to the selected connection.';
                entry.code = 'missing_key';
            } else if (!model.modelId.trim()) {
                entry.error = 'Enter the model identifier to call.';
                entry.code = 'missing_model';
            } else {
                entry.pending = true;
                entry.target = {
                    id: model.id,
                    provider: connection.provider,
                    baseUrl: connection.provider === 'custom' ? connection.baseUrl.trim() : null,
                    apiKey: connection.apiKey.trim(),
                    model: model.modelId.trim()
                };
            }
            return entry;
        });
    }

    function dispatch(targets, prompt) {
        return fetch(API_BASE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ prompt: prompt, conversationHistory: [], targets: targets })
        }).then(function (response) {
            return response.json().catch(function () { return null; }).then(function (data) {
                if (!response.ok) {
                    var detail = data && (data.detail || data.error);
                    throw new Error(typeof detail === 'string' ? detail : 'The request failed. Please try again.');
                }
                if (!data || !Array.isArray(data.results)) {
                    throw new Error('The server returned an unexpected response.');
                }
                return data.results;
            });
        });
    }

    function applyResults(results) {
        results.forEach(function (result) {
            if (!result || !result.id) return;
            state.results[result.id] = result.ok
                ? {
                    status: 'ok',
                    model: result.model,
                    provider: result.provider,
                    text: result.text
                }
                : {
                    status: 'error',
                    model: result.model,
                    provider: result.provider,
                    error: result.error || 'This model could not complete the request.',
                    code: result.code || 'provider_error'
                };
        });
    }

    function compare() {
        var prompt = elements.byokPrompt.value.trim();

        if (!prompt) {
            notify('Write a prompt first, then compare.', 'warning');
            elements.byokPrompt.focus();
            return;
        }

        var plan = buildPlan();

        if (!plan.length) {
            notify('Add at least one model to compare.', 'warning');
            return;
        }

        state.results = {};
        plan.forEach(function (entry) {
            if (entry.pending) {
                state.results[entry.id] = {
                    status: 'loading',
                    model: entry.model,
                    provider: entry.provider
                };
            } else {
                state.results[entry.id] = {
                    status: 'error',
                    model: entry.model || '—',
                    provider: entry.provider,
                    error: entry.error,
                    code: entry.code
                };
            }
        });

        var targets = plan.filter(function (entry) {
            return entry.pending;
        }).map(function (entry) {
            return entry.target;
        });

        if (targets.length > MAX_MODELS) {
            notify('You can compare up to ' + MAX_MODELS + ' models at once.', 'warning');
            state.busy = false;
            renderResults();
            return;
        }

        renderResults();

        if (!targets.length) {
            notify('Check the highlighted fields before comparing.', 'error');
            return;
        }

        state.busy = true;
        updateStatus();

        dispatch(targets, prompt)
            .then(applyResults)
            .catch(function (error) {
                targets.forEach(function (target) {
                    if (!state.results[target.id] || state.results[target.id].status === 'loading') {
                        state.results[target.id] = {
                            status: 'error',
                            model: target.model,
                            provider: target.provider,
                            error: (error && error.message) || 'The request failed. Please try again.',
                            code: 'network_error'
                        };
                    }
                });
                notify((error && error.message) || 'The request failed. Please try again.', 'error');
            })
            .finally(function () {
                state.busy = false;
                renderResults();
            });
    }

    function retryModel(id) {
        var model = getModel(id);
        if (!model) return;

        var connection = getConnection(model.connectionId);
        var prompt = elements.byokPrompt.value.trim();

        if (!connection || !connection.apiKey.trim() || !model.modelId.trim() || !prompt) {
            compare();
            return;
        }

        var target = {
            id: model.id,
            provider: connection.provider,
            baseUrl: connection.provider === 'custom' ? connection.baseUrl.trim() : null,
            apiKey: connection.apiKey.trim(),
            model: model.modelId.trim()
        };

        state.results[id] = {
            status: 'loading',
            model: target.model,
            provider: target.provider
        };
        state.busy = true;
        renderResults();

        dispatch([target], prompt)
            .then(applyResults)
            .catch(function (error) {
                state.results[id] = {
                    status: 'error',
                    model: target.model,
                    provider: target.provider,
                    error: (error && error.message) || 'The request failed. Please try again.',
                    code: 'network_error'
                };
            })
            .finally(function () {
                state.busy = false;
                renderResults();
            });
    }

    function clearKeys() {
        state.connections.forEach(function (connection) {
            connection.apiKey = '';
        });
        state.results = {};
        renderConnections();
        renderResults();
        notify('Keys cleared from memory.', 'success');
    }

    /* ----------------------------- utilities ------------------------------ */

    function notify(message, type) {
        var container = document.getElementById('notifications');
        if (!container) return;

        var toast = el('div', 'notification is-' + (type || 'info'), message);
        container.appendChild(toast);

        window.requestAnimationFrame(function () {
            toast.classList.add('is-visible');
        });

        window.setTimeout(function () {
            toast.classList.remove('is-visible');
            window.setTimeout(function () {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 220);
        }, 4200);
    }

    function loadPresets() {
        fetch(API_BASE + '?presets=true', { headers: { Accept: 'application/json' } })
            .then(function (response) {
                return response.ok ? response.json() : null;
            })
            .then(function (data) {
                if (data && Array.isArray(data.presets) && data.presets.length) {
                    state.presets = data.presets;
                    renderConnections();
                    renderModels();
                }
            })
            .catch(function () {
                /* Keep the bundled fallback presets. */
            });
    }

    function cacheElements() {
        elements.connectionList = document.getElementById('connectionList');
        elements.modelList = document.getElementById('modelList');
        elements.byokPrompt = document.getElementById('byokPrompt');
        elements.byokResults = document.getElementById('byokResults');
        elements.byokStatus = document.getElementById('byokStatus');
        elements.targetCount = document.getElementById('targetCount');
    }

    function bindEvents() {
        document.getElementById('addConnectionBtn').addEventListener('click', addConnection);
        document.getElementById('addModelBtn').addEventListener('click', addModel);
        document.getElementById('byokCompareBtn').addEventListener('click', compare);
        document.getElementById('byokClearBtn').addEventListener('click', clearKeys);

        elements.byokPrompt.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                compare();
            }
        });
    }

    function init() {
        cacheElements();
        if (!elements.connectionList) return;

        ensureDefaults();
        bindEvents();
        renderConnections();
        renderModels();
        renderResults();
        loadPresets();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();