/* MultiMind workspace application
 *
 * Vanilla JS, no build step. Responsibilities are split into:
 *   - ConversationStore: local conversation persistence
 *   - MultiMindWorkspace: rendering, model requests, UI state
 *
 * Security notes:
 *   - Conversation titles and user text are only ever written with textContent.
 *   - Model Markdown goes through MultiMindMarkdown, which escapes HTML first.
 *   - All request URLs come from MultiMindConfig (same-origin /api by default).
 */
(function () {
    'use strict';

    var CONFIG = window.MultiMindConfig;
    var MARKDOWN = window.MultiMindMarkdown;

    if (!CONFIG || !MARKDOWN) {
        throw new Error('MultiMind configuration failed to load.');
    }

    var API_BASE = CONFIG.apiBase;
    var MODEL_ORDER = CONFIG.modelOrder;
    var MODELS = CONFIG.models;

    var SVG_NS = 'http://www.w3.org/2000/svg';

    // Brand marks and colours mirror the landing page product preview exactly.
    var MODEL_MARKS = {
        gemini: { mark: 'mark-gemini', brand: '#4285F4', soft: '#eef4ff' },
        deepseek: { mark: 'mark-deepseek', brand: '#4D6BFE', soft: '#eef1ff' },
        gptoss: { mark: 'mark-gptoss', brand: '#10A37F', soft: '#eafaf4' },
        llama: { mark: 'mark-llama', brand: '#0866FF', soft: '#eef4ff' }
    };

    var STORAGE_KEY = 'multimind_conversations';
    var CURRENT_KEY = 'multimind_current_conversation';
    var MAX_PROMPT_CHARS = 8000;
    var REQUEST_TIMEOUT_MS = 50000;
    var HEALTH_TIMEOUT_MS = 6000;

    var STATUS_LABELS = {
        checking: 'Checking',
        online: 'Online',
        unconfigured: 'No key',
        offline: 'Offline',
        loading: 'Thinking',
        error: 'Error'
    };

    function icon(paths, size) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('width', String(size || 14));
        svg.setAttribute('height', String(size || 14));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('aria-hidden', 'true');
        paths.forEach(function (d) {
            var path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            svg.appendChild(path);
        });
        return svg;
    }

    // Builds the same circular model mark used throughout the landing page.
    function createModelMark(key, className) {
        var meta = MODEL_MARKS[key] || MODEL_MARKS.gemini;
        var mark = document.createElement('span');
        mark.className = className || 'model-mark model-mark-sm';
        mark.style.setProperty('--brand', meta.brand);
        mark.style.setProperty('--brand-soft', meta.soft);
        mark.setAttribute('aria-hidden', 'true');

        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        var use = document.createElementNS(SVG_NS, 'use');
        use.setAttribute('href', '#' + meta.mark);
        svg.appendChild(use);
        mark.appendChild(svg);
        return mark;
    }

    function iconButton(label, paths, className) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'icon-button ' + (className || '');
        button.setAttribute('aria-label', label);
        button.title = label;
        button.appendChild(icon(paths, 15));
        return button;
    }

    function formatRelativeDate(value) {
        var date = new Date(value);
        if (Number.isNaN(date.getTime())) return '';

        var now = new Date();
        var startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        var startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        var dayDifference = Math.round((startOfToday - startOfDate) / 86400000);

        if (dayDifference === 0) return 'Today';
        if (dayDifference === 1) return 'Yesterday';
        if (dayDifference > 1 && dayDifference < 7) return dayDifference + ' days ago';
        return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }

    /* ----------------------------------------------------------------------
       Conversation persistence
       ---------------------------------------------------------------------- */

    function ConversationStore() {
        this.conversations = {};
        this.currentId = null;
        this.load();
    }

    ConversationStore.prototype.load = function () {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    this.conversations = parsed;
                }
            }
            this.currentId = localStorage.getItem(CURRENT_KEY);
            if (this.currentId && !this.conversations[this.currentId]) {
                this.currentId = null;
            }
        } catch (error) {
            this.conversations = {};
            this.currentId = null;
        }
    };

    ConversationStore.prototype.save = function () {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.conversations));
            if (this.currentId) {
                localStorage.setItem(CURRENT_KEY, this.currentId);
            } else {
                localStorage.removeItem(CURRENT_KEY);
            }
            return true;
        } catch (error) {
            return false;
        }
    };

    ConversationStore.prototype.create = function () {
        var id = 'conv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
        this.conversations[id] = {
            id: id,
            title: 'New conversation',
            messages: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };
        this.currentId = id;
        this.save();
        return this.conversations[id];
    };

    ConversationStore.prototype.current = function () {
        if (!this.currentId) return null;
        return this.conversations[this.currentId] || null;
    };

    ConversationStore.prototype.all = function () {
        var self = this;
        return Object.keys(this.conversations)
            .map(function (id) { return self.conversations[id]; })
            .filter(function (conversation) {
                return conversation && Array.isArray(conversation.messages);
            })
            .sort(function (a, b) {
                return new Date(b.updatedAt) - new Date(a.updatedAt);
            });
    };

    ConversationStore.prototype.switchTo = function (id) {
        if (!this.conversations[id]) return false;
        this.currentId = id;
        this.save();
        return true;
    };

    ConversationStore.prototype.remove = function (id) {
        delete this.conversations[id];
        if (this.currentId === id) {
            this.currentId = null;
        }
        this.save();
    };

    ConversationStore.prototype.rename = function (id, title) {
        var conversation = this.conversations[id];
        if (!conversation) return;
        conversation.title = title;
        conversation.updatedAt = new Date().toISOString();
        this.save();
    };

    ConversationStore.prototype.clearMessages = function () {
        var conversation = this.current();
        if (!conversation) return;
        conversation.messages = [];
        conversation.updatedAt = new Date().toISOString();
        this.save();
    };

    ConversationStore.prototype.addMessage = function (message) {
        var conversation = this.current() || this.create();
        conversation.messages.push({
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9),
            type: message.type,
            content: message.content,
            model: message.model || null,
            timestamp: new Date().toISOString()
        });

        if (conversation.messages.length === 1 && message.type === 'user') {
            conversation.title = this.titleFromPrompt(message.content);
        }

        conversation.updatedAt = new Date().toISOString();
        this.save();
        return conversation;
    };

    ConversationStore.prototype.titleFromPrompt = function (content) {
        var cleaned = String(content).replace(/\s+/g, ' ').trim();
        if (cleaned.length <= 52) return cleaned || 'New conversation';
        return cleaned.slice(0, 52).replace(/\s+\S*$/, '') + '…';
    };

    ConversationStore.prototype.context = function (limit, charBudget) {
        var conversation = this.current();
        if (!conversation) return [];

        var messages = conversation.messages;
        var result = [];
        var totalChars = 0;
        var messageLimit = limit || 16;
        var maxChars = charBudget || 16000;

        for (var index = messages.length - 1; index >= 0; index -= 1) {
            var message = messages[index];
            if (!message || !message.content) continue;
            if (message.type !== 'user' && message.type !== 'ai') continue;

            // Only one assistant reply per exchange is needed for context.
            if (message.type === 'ai') {
                var alreadyHaveAssistant = result.length > 0 && result[0].role === 'assistant';
                if (alreadyHaveAssistant) continue;
            }

            var content = String(message.content).slice(0, 8000);
            totalChars += content.length;
            if (totalChars > maxChars) break;

            result.unshift({
                role: message.type === 'user' ? 'user' : 'assistant',
                content: content
            });

            if (result.length >= messageLimit) break;
        }

        return result;
    };

    /* ----------------------------------------------------------------------
       Workspace
       ---------------------------------------------------------------------- */

    function MultiMindWorkspace() {
        this.store = new ConversationStore();
        this.selectedModel = 'all';
        this.mobileModel = MODEL_ORDER[0];
        this.status = {};
        this.busy = {};
        this.lastPrompt = '';
        this.lastRequest = {};
        this.lastResponses = {};
        this.panels = {};
        this.emptyStates = {};
        this.searchTerm = '';
        this.isProcessing = false;
        this.menuOpen = false;
        this.controllers = {};
        this.generation = 0;

        MODEL_ORDER.forEach(function (key) {
            this.status[key] = 'checking';
        }, this);
    }

    MultiMindWorkspace.prototype.init = function () {
        this.buildPanels();
        this.buildMobileTabs();
        this.buildModelMenu();
        this.bindEvents();
        this.renderConversationHistory();
        this.loadCurrentConversation();
        this.refreshSelectionUI();
        this.checkHealth();
        this.focusInput();
    };

    /* ----------------------------- panel UI ------------------------------ */

    MultiMindWorkspace.prototype.buildPanels = function () {
        var grid = document.getElementById('responseGrid');
        if (!grid) return;
        grid.textContent = '';

        var self = this;

        MODEL_ORDER.forEach(function (key) {
            var model = MODELS[key];
            var panel = document.createElement('article');
            panel.className = 'model-panel';
            panel.dataset.model = key;
            panel.style.setProperty('--model-accent', model.accent);
            panel.setAttribute('aria-labelledby', 'panel-title-' + key);

            var header = document.createElement('div');
            header.className = 'panel-header';

            var badge = createModelMark(key, 'model-mark model-mark-sm');
            badge.id = 'panel-mark-' + key;

            var identity = document.createElement('div');
            identity.className = 'model-identity';

            var name = document.createElement('span');
            name.className = 'model-name';
            name.id = 'panel-title-' + key;
            name.textContent = model.name;

            var provider = document.createElement('span');
            provider.className = 'model-provider';
            provider.textContent = model.provider;

            identity.appendChild(name);
            identity.appendChild(provider);

            var status = document.createElement('span');
            status.className = 'status-pill is-checking';
            status.id = 'status-' + key;
            status.textContent = STATUS_LABELS.checking;

            var actions = document.createElement('div');
            actions.className = 'panel-actions';

            var copyButton = iconButton(
                'Copy latest response from ' + model.name,
                ['M9 9h10v12H9z', 'M5 15H3V3h12v2']
            );
            copyButton.disabled = true;

            var retryButton = iconButton(
                'Retry ' + model.name,
                ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5']
            );
            retryButton.disabled = true;

            var expandButton = iconButton(
                'Expand ' + model.name,
                ['M8 3H3v5', 'M16 21h5v-5', 'M21 8V3h-5', 'M3 16v5h5']
            );

            actions.appendChild(copyButton);
            actions.appendChild(retryButton);
            actions.appendChild(expandButton);

            header.appendChild(badge);
            header.appendChild(identity);
            header.appendChild(status);
            header.appendChild(actions);

            var messages = document.createElement('div');
            messages.className = 'panel-messages';
            messages.id = 'messages-' + key;
            messages.setAttribute('role', 'log');
            messages.setAttribute('aria-label', model.name + ' responses');

            var empty = document.createElement('div');
            empty.className = 'panel-empty';
            var emptyMark = createModelMark(key, 'panel-empty-mark');
            var emptyText = document.createElement('p');
            emptyText.textContent = 'Send a prompt to see how ' + model.shortName + ' answers.';
            empty.appendChild(emptyMark);
            empty.appendChild(emptyText);
            messages.appendChild(empty);

            panel.appendChild(header);
            panel.appendChild(messages);
            grid.appendChild(panel);

            self.panels[key] = panel;
            self.emptyStates[key] = empty;

            copyButton.addEventListener('click', function () {
                self.copyLatest(key);
            });
            retryButton.addEventListener('click', function () {
                self.retryModel(key);
            });
            expandButton.addEventListener('click', function () {
                self.toggleMaximize(key);
            });
        });

        grid.addEventListener('click', function (event) {
            if (event.target === grid) {
                self.closeMaximized();
            }
        });
    };

    MultiMindWorkspace.prototype.buildMobileTabs = function () {
        var tabs = document.getElementById('modelTabs');
        if (!tabs) return;
        tabs.textContent = '';

        var self = this;
        MODEL_ORDER.forEach(function (key) {
            var model = MODELS[key];
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'mobile-model-tab';
            button.dataset.model = key;
            button.setAttribute('role', 'tab');
            button.setAttribute('aria-selected', 'false');

            var badge = createModelMark(key, 'model-mark model-mark-xs');
            badge.setAttribute('aria-hidden', 'true');

            var label = document.createElement('span');
            label.textContent = model.shortName;

            button.appendChild(badge);
            button.appendChild(label);
            button.addEventListener('click', function () {
                self.setMobileModel(key);
            });
            tabs.appendChild(button);
        });
    };

    MultiMindWorkspace.prototype.buildModelMenu = function () {
        var menu = document.getElementById('modelMenu');
        if (!menu) return;
        menu.textContent = '';

        var self = this;

        var allOption = this.createModelOption({
            key: 'all',
            name: 'All models',
            provider: 'Send one prompt to every model',
            monogram: 'M',
            accent: 'var(--accent)'
        }, this.selectedModel === 'all');
        menu.appendChild(allOption);

        MODEL_ORDER.forEach(function (key) {
            var option = self.createModelOption(MODELS[key], self.selectedModel === key);
            menu.appendChild(option);
        });
    };

    MultiMindWorkspace.prototype.createModelOption = function (model, selected) {
        var self = this;
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'model-option' + (selected ? ' is-selected' : '');
        button.dataset.model = model.key;
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', selected ? 'true' : 'false');

        var badge;
        if (model.key === 'all') {
            badge = document.createElement('span');
            badge.className = 'model-mark model-mark-sm model-mark-all';
            badge.setAttribute('aria-hidden', 'true');
            var allSvg = document.createElementNS(SVG_NS, 'svg');
            allSvg.setAttribute('viewBox', '0 0 24 24');
            var allUse = document.createElementNS(SVG_NS, 'use');
            allUse.setAttribute('href', '#i-grid');
            allSvg.appendChild(allUse);
            badge.appendChild(allSvg);
        } else {
            badge = createModelMark(model.key, 'model-mark model-mark-sm');
            badge.setAttribute('aria-hidden', 'true');
        }

        var copy = document.createElement('span');
        copy.className = 'model-option-copy';
        var name = document.createElement('span');
        name.className = 'model-option-name';
        name.textContent = model.name;
        var provider = document.createElement('span');
        provider.className = 'model-option-provider';
        provider.textContent = model.provider;
        copy.appendChild(name);
        copy.appendChild(provider);

        button.appendChild(badge);
        button.appendChild(copy);

        if (selected) {
            var check = document.createElement('span');
            check.className = 'model-option-check';
            check.textContent = '✓';
            button.appendChild(check);
        }

        button.addEventListener('click', function () {
            self.selectModel(model.key);
        });

        return button;
    };

    /* ----------------------------- events ------------------------------- */

    MultiMindWorkspace.prototype.bindEvents = function () {
        var self = this;

        var sendButton = document.getElementById('sendButton');
        var messageInput = document.getElementById('messageInput');
        var enhanceButton = document.getElementById('enhanceButton');
        var newChatButton = document.getElementById('newChatBtn');
        var clearButton = document.getElementById('clearWorkspaceBtn');
        var searchInput = document.getElementById('conversationSearch');
        var pickerButton = document.getElementById('modelPickerBtn');
        var sidebarOpen = document.getElementById('sidebarOpenBtn');
        var sidebarClose = document.getElementById('sidebarCloseBtn');
        var sidebarOverlay = document.getElementById('sidebarOverlay');
        var historyNav = document.getElementById('historyNavBtn');
        var focusNav = document.getElementById('focusNavBtn');

        sendButton.addEventListener('click', function () {
            self.sendMessage();
        });

        messageInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                event.preventDefault();
                self.sendMessage();
            }
        });

        messageInput.addEventListener('input', function () {
            self.resizeInput();
        });

        enhanceButton.addEventListener('click', function () {
            self.improvePrompt();
        });

        newChatButton.addEventListener('click', function () {
            self.newConversation();
        });

        clearButton.addEventListener('click', function () {
            self.clearCurrentConversation();
        });

        searchInput.addEventListener('input', function () {
            self.searchTerm = searchInput.value.trim().toLowerCase();
            self.renderConversationHistory();
        });

        pickerButton.addEventListener('click', function (event) {
            event.stopPropagation();
            self.toggleModelMenu();
        });

        sidebarOpen.addEventListener('click', function () {
            self.openSidebar();
        });

        sidebarClose.addEventListener('click', function () {
            self.closeSidebar();
        });

        sidebarOverlay.addEventListener('click', function () {
            self.closeSidebar();
        });

        if (historyNav) {
            historyNav.addEventListener('click', function () {
                self.openSidebar();
                var search = document.getElementById('conversationSearch');
                if (search) search.focus();
            });
        }

        if (focusNav) {
            focusNav.addEventListener('click', function () {
                self.toggleFocusMode();
            });
        }

        document.addEventListener('click', function (event) {
            if (self.menuOpen && !event.target.closest('.model-picker')) {
                self.closeModelMenu();
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                self.closeModelMenu();
                self.closeSidebar();
                self.closeMaximized();
            }

            var modifier = event.ctrlKey || event.metaKey;
            if (!modifier) return;

            if (event.key === 'Enter') {
                event.preventDefault();
                self.sendMessage();
                return;
            }

            var number = Number(event.key);
            if (number === 1) {
                event.preventDefault();
                self.selectModel('all');
            } else if (number >= 2 && number <= MODEL_ORDER.length + 1) {
                event.preventDefault();
                self.selectModel(MODEL_ORDER[number - 2]);
            }
        });

        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) self.checkHealth();
        });

        window.addEventListener('online', function () {
            self.checkHealth();
        });
    };

    /* ----------------------------- health ------------------------------- */

    MultiMindWorkspace.prototype.checkHealth = function () {
        var self = this;

        MODEL_ORDER.forEach(function (key) {
            self.setStatus(key, 'checking', STATUS_LABELS.checking);
        });

        var checks = MODEL_ORDER.map(function (key) {
            var controller = new AbortController();
            var timer = setTimeout(function () { controller.abort(); }, HEALTH_TIMEOUT_MS);

            return fetch(API_BASE + '/' + key + '/health', {
                method: 'GET',
                headers: { Accept: 'application/json' },
                signal: controller.signal
            })
                .then(function (response) {
                    if (!response.ok) throw new Error('Health check failed');
                    return response.json();
                })
                .then(function (data) {
                    if (data && data.configured) {
                        self.setStatus(key, 'online', STATUS_LABELS.online);
                    } else {
                        self.setStatus(key, 'unconfigured', STATUS_LABELS.unconfigured);
                    }
                })
                .catch(function () {
                    self.setStatus(key, 'offline', STATUS_LABELS.offline);
                })
                .finally(function () {
                    clearTimeout(timer);
                });
        });

        Promise.allSettled(checks).then(function () {
            self.updateModelSummary();
        });
    };

    MultiMindWorkspace.prototype.setStatus = function (key, state, label) {
        this.status[key] = state;
        var element = document.getElementById('status-' + key);
        if (!element) return;
        element.className = 'status-pill is-' + state;
        element.textContent = label || STATUS_LABELS[state] || state;
    };

    MultiMindWorkspace.prototype.updateModelSummary = function () {
        var summary = document.getElementById('modelSummary');
        if (!summary) return;

        var self = this;
        var online = MODEL_ORDER.filter(function (key) {
            return self.status[key] === 'online';
        }).length;
        var unconfigured = MODEL_ORDER.filter(function (key) {
            return self.status[key] === 'unconfigured';
        }).length;

        summary.textContent = online + ' of ' + MODEL_ORDER.length + ' models ready' +
            (unconfigured ? ' · ' + unconfigured + ' without a key' : '');
        summary.classList.remove('is-ready', 'is-partial', 'is-offline');

        if (online === MODEL_ORDER.length) {
            summary.classList.add('is-ready');
        } else if (online > 0) {
            summary.classList.add('is-partial');
        } else {
            summary.classList.add('is-offline');
        }
    };

    /* -------------------------- sending prompts ------------------------- */

    MultiMindWorkspace.prototype.sendMessage = function () {
        var input = document.getElementById('messageInput');
        var prompt = input.value.trim();

        if (!prompt || this.isProcessing) return;

        if (prompt.length > MAX_PROMPT_CHARS) {
            this.notify('Prompts are limited to ' + MAX_PROMPT_CHARS.toLocaleString() + ' characters.', 'error');
            return;
        }

        if (!this.store.current()) {
            this.store.create();
        }

        var history = this.store.context();
        this.lastPrompt = prompt;
        this.store.addMessage({ type: 'user', content: prompt, model: null });

        input.value = '';
        this.resizeInput();
        this.setProcessing(true);
        this.updateHeading();

        var targets = this.selectedModel === 'all'
            ? MODEL_ORDER.slice()
            : [this.selectedModel];

        this.renderConversationHistory();

        var self = this;
        var tasks = targets.map(function (key) {
            self.appendUserMessage(key, prompt);
            return self.sendToModel(key, prompt, history);
        });

        Promise.allSettled(tasks).then(function () {
            self.setProcessing(false);
            self.renderConversationHistory();
        });
    };

    MultiMindWorkspace.prototype.sendToModel = function (key, prompt, history) {
        var self = this;
        var model = MODELS[key];

        if (!model || this.busy[key]) {
            return Promise.resolve();
        }

        if (this.status[key] === 'unconfigured') {
            this.removeEmptyState(key);
            this.appendNotice(key, model.name + ' is not configured on this server. Add its provider key to enable it.');
            return Promise.resolve();
        }

        this.busy[key] = true;
        this.lastRequest[key] = { prompt: prompt, history: history || [] };
        this.setStatus(key, 'loading', STATUS_LABELS.loading);
        this.setPanelActionsEnabled(key, true);
        this.removeEmptyState(key);

        var generation = this.generation;
        var loading = this.appendLoading(key, model);
        var controller = new AbortController();
        this.controllers[key] = controller;
        var timer = setTimeout(function () {
            controller.abort();
        }, REQUEST_TIMEOUT_MS);

        var payload = {
            prompt: prompt,
            conversationHistory: history || [],
            instructions: null
        };

        return fetch(API_BASE + '/' + key, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json'
            },
            body: JSON.stringify(payload),
            signal: controller.signal
        })
            .then(function (response) {
                return response.json().catch(function () { return null; }).then(function (data) {
                    if (!response.ok) {
                        throw self.errorFromResponse(response.status, data);
                    }
                    if (!data || typeof data.response !== 'string' || !data.response.trim()) {
                        throw new Error(model.name + ' returned an empty response. Please retry.');
                    }
                    return data.response.trim();
                });
            })
            .then(function (text) {
                if (generation !== self.generation) return;
                loading.remove();
                self.lastResponses[key] = text;
                self.store.addMessage({ type: 'ai', content: text, model: key });
                self.appendAssistantMessage(key, text);
                self.setStatus(key, 'online', STATUS_LABELS.online);
                self.setPanelActionsEnabled(key, false);
                self.renderConversationHistory();
                self.updateHeading();
            })
            .catch(function (error) {
                if (generation !== self.generation) return;
                loading.remove();
                var message = error && error.name === 'AbortError'
                    ? model.name + ' took too long to respond. Please retry.'
                    : (error && error.message) || 'The request failed. Please retry.';
                self.appendErrorMessage(key, message);
                self.setStatus(key, error && error.status === 503 ? 'unconfigured' : 'error', error && error.status === 503 ? STATUS_LABELS.unconfigured : STATUS_LABELS.error);
                self.setPanelActionsEnabled(key, false);
                self.updateModelSummary();
            })
            .finally(function () {
                clearTimeout(timer);
                if (self.controllers[key] === controller) {
                    delete self.controllers[key];
                }
                if (generation === self.generation) {
                    self.busy[key] = false;
                }
            });
    };

    MultiMindWorkspace.prototype.errorFromResponse = function (status, data) {
        var message = 'The request failed. Please retry.';

        if (data) {
            if (typeof data.detail === 'string' && data.detail.trim()) {
                message = data.detail.trim();
            } else if (Array.isArray(data.detail) && data.detail.length) {
                message = 'The request was rejected because its content was invalid.';
            }
        } else if (status === 429) {
            message = 'Too many requests. Please wait a moment and try again.';
        } else if (status === 503) {
            message = 'This model is not configured on the server.';
        } else if (status === 504) {
            message = 'The model took too long to respond. Please retry.';
        } else if (status === 413) {
            message = 'That prompt or conversation is too large.';
        }

        var error = new Error(message);
        error.status = status;
        return error;
    };

    MultiMindWorkspace.prototype.retryModel = function (key) {
        var request = this.lastRequest[key];
        if (!request) {
            if (!this.lastPrompt) return;
            request = { prompt: this.lastPrompt, history: this.store.context() };
        }
        this.sendToModel(key, request.prompt, request.history);
    };

    MultiMindWorkspace.prototype.appendUserMessage = function (key, text) {
        var container = this.messagesContainer(key);
        if (!container) return;
        this.removeEmptyState(key);

        var message = document.createElement('div');
        message.className = 'message message-user';
        message.textContent = text;
        container.appendChild(message);
        this.scrollPanel(key);
    };

    MultiMindWorkspace.prototype.appendAssistantMessage = function (key, text) {
        var container = this.messagesContainer(key);
        if (!container) return;
        this.removeEmptyState(key);

        var message = document.createElement('div');
        message.className = 'message message-assistant';
        message.innerHTML = MARKDOWN.renderMarkdown(text);

        var meta = document.createElement('div');
        meta.className = 'message-meta';

        var copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'message-retry';
        copy.textContent = 'Copy';
        copy.addEventListener('click', function () {
            this.copyText(text, 'Response copied.');
        }.bind(this));

        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'message-retry';
        retry.textContent = 'Retry';
        retry.addEventListener('click', function () {
            this.retryModel(key);
        }.bind(this));

        meta.appendChild(copy);
        meta.appendChild(retry);
        message.appendChild(meta);
        container.appendChild(message);
        this.scrollPanel(key);
    };

    MultiMindWorkspace.prototype.appendErrorMessage = function (key, text) {
        var container = this.messagesContainer(key);
        if (!container) return;
        this.removeEmptyState(key);

        var message = document.createElement('div');
        message.className = 'message message-assistant is-error';
        message.textContent = text;

        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'message-retry';
        retry.textContent = 'Retry this model';
        retry.addEventListener('click', function () {
            this.retryModel(key);
        }.bind(this));
        message.appendChild(document.createElement('br'));
        message.appendChild(retry);

        container.appendChild(message);
        this.scrollPanel(key);
    };

    MultiMindWorkspace.prototype.appendNotice = function (key, text) {
        var container = this.messagesContainer(key);
        if (!container) return;
        var notice = document.createElement('div');
        notice.className = 'message message-assistant is-error';
        notice.textContent = text;
        container.appendChild(notice);
        this.scrollPanel(key);
    };

    MultiMindWorkspace.prototype.appendLoading = function (key, model) {
        var container = this.messagesContainer(key);
        var wrapper = document.createElement('div');
        wrapper.className = 'message message-assistant';

        var dots = document.createElement('div');
        dots.className = 'typing-indicator';
        for (var index = 0; index < 3; index += 1) {
            dots.appendChild(document.createElement('span'));
        }

        var label = document.createElement('span');
        label.className = 'typing-label';
        label.textContent = 'Waiting for ' + model.shortName + '…';

        wrapper.appendChild(dots);
        wrapper.appendChild(label);
        container.appendChild(wrapper);
        this.scrollPanel(key);
        return wrapper;
    };

    MultiMindWorkspace.prototype.messagesContainer = function (key) {
        return document.getElementById('messages-' + key);
    };

    MultiMindWorkspace.prototype.scrollPanel = function (key) {
        var container = this.messagesContainer(key);
        if (container) {
            container.scrollTop = container.scrollHeight;
        }
    };

    MultiMindWorkspace.prototype.removeEmptyState = function (key) {
        var empty = this.emptyStates[key];
        if (empty && empty.parentNode) {
            empty.parentNode.removeChild(empty);
        }
    };

    MultiMindWorkspace.prototype.restoreEmptyStates = function () {
        var self = this;
        MODEL_ORDER.forEach(function (key) {
            var empty = self.emptyStates[key];
            if (empty && !empty.parentNode) {
                var container = self.messagesContainer(key);
                container.appendChild(empty);
                container.scrollTop = 0;
            }
        });
    };

    MultiMindWorkspace.prototype.clearPanelMessages = function () {
        var self = this;
        MODEL_ORDER.forEach(function (key) {
            var container = self.messagesContainer(key);
            if (container) container.textContent = '';
        });
        this.restoreEmptyStates();
    };

    MultiMindWorkspace.prototype.setPanelActionsEnabled = function (key, loading) {
        var panel = this.panels[key];
        if (!panel) return;
        var buttons = panel.querySelectorAll('.panel-actions .icon-button');
        if (buttons.length >= 2) {
            buttons[0].disabled = loading || !this.lastResponses[key];
            buttons[1].disabled = loading || !this.lastRequest[key];
        }
    };

    /* -------------------------- prompt enhancement ---------------------- */

    MultiMindWorkspace.prototype.improvePrompt = function () {
        var self = this;
        var input = document.getElementById('messageInput');
        var button = document.getElementById('enhanceButton');
        var prompt = input.value.trim();

        if (!prompt) {
            this.notify('Write a prompt first, then improve it.', 'warning');
            input.focus();
            return;
        }

        if (prompt.length > MAX_PROMPT_CHARS) {
            this.notify('Prompts are limited to ' + MAX_PROMPT_CHARS.toLocaleString() + ' characters.', 'error');
            return;
        }

        button.disabled = true;

        fetch(API_BASE + '/enhance', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json'
            },
            body: JSON.stringify({ prompt: prompt })
        })
            .then(function (response) {
                return response.json().catch(function () { return null; }).then(function (data) {
                    if (!response.ok) {
                        throw self.errorFromResponse(response.status, data);
                    }
                    return data;
                });
            })
            .then(function (data) {
                if (!data || typeof data.improved_prompt !== 'string' || !data.improved_prompt.trim()) {
                    throw new Error('The enhancement service returned an empty prompt.');
                }
                if (data.improved_prompt.trim() === prompt) {
                    self.notify('That prompt is already clear. No changes made.', 'info');
                    return;
                }
                input.value = data.improved_prompt.trim();
                self.resizeInput();
                input.focus();
                self.notify('Prompt improved. Review it before sending.', 'success');
            })
            .catch(function (error) {
                self.notify((error && error.message) || 'Prompt enhancement failed.', 'error');
            })
            .finally(function () {
                button.disabled = false;
            });
    };

    /* -------------------------- conversations --------------------------- */

    MultiMindWorkspace.prototype.renderConversationHistory = function () {
        var container = document.getElementById('conversationHistory');
        var count = document.getElementById('conversationCount');
        if (!container) return;

        var self = this;
        var conversations = this.store.all();
        var filtered = conversations.filter(function (conversation) {
            if (!self.searchTerm) return true;
            if (String(conversation.title).toLowerCase().indexOf(self.searchTerm) !== -1) return true;
            return conversation.messages.some(function (message) {
                return String(message.content || '').toLowerCase().indexOf(self.searchTerm) !== -1;
            });
        });

        if (count) count.textContent = String(conversations.length);
        container.textContent = '';

        if (!filtered.length) {
            var empty = document.createElement('p');
            empty.className = 'conversation-empty';
            empty.textContent = this.searchTerm
                ? 'No conversations match that search.'
                : 'No conversations yet. Start with a prompt below.';
            container.appendChild(empty);
            return;
        }

        filtered.forEach(function (conversation) {
            var isActive = conversation.id === self.store.currentId;

            var item = document.createElement('div');
            item.className = 'conversation-item' + (isActive ? ' is-active' : '');
            item.setAttribute('role', 'button');
            item.setAttribute('tabindex', '0');
            item.dataset.id = conversation.id;

            var title = document.createElement('span');
            title.className = 'conversation-title';
            title.textContent = conversation.title || 'New conversation';

            var date = document.createElement('span');
            date.className = 'conversation-date';
            date.textContent = formatRelativeDate(conversation.updatedAt);

            var actions = document.createElement('div');
            actions.className = 'conversation-actions';

            var rename = iconButton(
                'Rename conversation',
                ['M4 20h4L19 9l-4-4L4 16v4z', 'M13 6l4 4'],
                'conversation-action'
            );
            rename.addEventListener('click', function (event) {
                event.stopPropagation();
                self.startRename(conversation.id, title);
            });

            var remove = iconButton(
                'Delete conversation',
                ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
                'conversation-action is-danger'
            );
            remove.addEventListener('click', function (event) {
                event.stopPropagation();
                self.deleteConversation(conversation.id);
            });

            actions.appendChild(rename);
            actions.appendChild(remove);

            item.appendChild(title);
            item.appendChild(date);
            item.appendChild(actions);

            item.addEventListener('click', function () {
                self.switchConversation(conversation.id);
            });
            item.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    self.switchConversation(conversation.id);
                }
            });

            container.appendChild(item);
        });
    };

    MultiMindWorkspace.prototype.startRename = function (id, titleElement) {
        var self = this;
        var conversation = this.store.conversations[id];
        if (!conversation) return;

        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'conversation-title-input';
        input.maxLength = 120;
        input.value = conversation.title || '';

        titleElement.style.display = 'none';
        titleElement.parentNode.insertBefore(input, titleElement);
        input.focus();
        input.select();

        var finished = false;

        function finish(save) {
            if (finished) return;
            finished = true;
            var value = input.value.trim();
            input.remove();
            titleElement.style.display = '';

            if (save && value && value !== conversation.title) {
                self.store.rename(id, value);
                if (id === self.store.currentId) self.updateHeading();
            }
            self.renderConversationHistory();
        }

        input.addEventListener('blur', function () { finish(true); });
        input.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                finish(true);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                finish(false);
            }
        });
    };

    MultiMindWorkspace.prototype.cancelInFlight = function () {
        this.generation += 1;
        var self = this;
        Object.keys(this.controllers).forEach(function (key) {
            try {
                self.controllers[key].abort();
            } catch (error) {
                // Ignore controllers that already settled.
            }
        });
        this.controllers = {};
        MODEL_ORDER.forEach(function (key) {
            self.busy[key] = false;
        });
    };

    MultiMindWorkspace.prototype.deleteConversation = function (id) {
        var conversation = this.store.conversations[id];
        if (!conversation) return;

        if (!window.confirm('Delete “' + conversation.title + '”? This cannot be undone.')) {
            return;
        }

        var wasCurrent = id === this.store.currentId;
        if (wasCurrent) {
            this.cancelInFlight();
        }
        this.store.remove(id);

        if (wasCurrent) {
            this.clearPanelMessages();
            this.lastPrompt = '';
            this.lastRequest = {};
            this.lastResponses = {};
            this.updateHeading();
        }

        this.renderConversationHistory();
    };

    MultiMindWorkspace.prototype.newConversation = function () {
        this.cancelInFlight();
        this.store.create();
        this.clearPanelMessages();
        this.lastPrompt = '';
        this.lastRequest = {};
        this.lastResponses = {};
        this.updateHeading();
        this.renderConversationHistory();
        this.closeSidebar();
        this.focusInput();
    };

    MultiMindWorkspace.prototype.switchConversation = function (id) {
        if (!this.store.switchTo(id)) return;
        this.cancelInFlight();
        this.loadCurrentConversation();
        this.renderConversationHistory();
        this.closeSidebar();
        this.focusInput();
    };

    MultiMindWorkspace.prototype.clearCurrentConversation = function () {
        if (!this.store.current()) {
            this.newConversation();
            return;
        }
        if (!window.confirm('Clear every message in this conversation?')) {
            return;
        }
        this.cancelInFlight();
        this.store.clearMessages();
        this.clearPanelMessages();
        this.lastPrompt = '';
        this.lastRequest = {};
        this.lastResponses = {};
        this.updateHeading();
        this.renderConversationHistory();
    };

    MultiMindWorkspace.prototype.loadCurrentConversation = function () {
        var conversation = this.store.current();
        this.clearPanelMessages();

        if (!conversation || !conversation.messages.length) {
            this.updateHeading();
            return;
        }

        var self = this;
        conversation.messages.forEach(function (message) {
            if (!message || !message.content) return;

            if (message.type === 'user') {
                MODEL_ORDER.forEach(function (key) {
                    self.appendUserMessage(key, message.content);
                });
            } else if (message.type === 'ai' && message.model && self.panels[message.model]) {
                self.lastResponses[message.model] = message.content;
                self.appendAssistantMessage(message.model, message.content);
                self.setPanelActionsEnabled(message.model, false);
            }
        });

        for (var index = conversation.messages.length - 1; index >= 0; index -= 1) {
            if (conversation.messages[index].type === 'user') {
                this.lastPrompt = conversation.messages[index].content;
                break;
            }
        }

        this.updateHeading();
    };

    MultiMindWorkspace.prototype.updateHeading = function () {
        var heading = document.getElementById('workspaceHeading');
        if (!heading) return;
        var conversation = this.store.current();
        heading.textContent = conversation && conversation.title
            ? conversation.title
            : 'New conversation';
    };

    /* ----------------------------- selection ---------------------------- */

    MultiMindWorkspace.prototype.selectModel = function (key) {
        if (key !== 'all' && !MODELS[key]) return;
        this.selectedModel = key;
        if (key !== 'all') this.mobileModel = key;
        this.refreshSelectionUI();
        this.closeModelMenu();
        this.focusInput();
    };

    MultiMindWorkspace.prototype.setMobileModel = function (key) {
        this.mobileModel = key;
        this.refreshSelectionUI();
    };

    MultiMindWorkspace.prototype.refreshSelectionUI = function () {
        var self = this;

        var pickerLabel = document.getElementById('modelPickerLabel');
        if (pickerLabel) {
            pickerLabel.textContent = this.selectedModel === 'all'
                ? 'All models'
                : MODELS[this.selectedModel].name;
        }

        var composerCount = document.getElementById('composerCount');
        if (composerCount) {
            composerCount.textContent = this.selectedModel === 'all'
                ? MODEL_ORDER.length + ' models selected'
                : '1 model selected';
        }

        var sendLabel = document.getElementById('sendButtonLabel');
        if (sendLabel) {
            sendLabel.textContent = this.selectedModel === 'all'
                ? 'Send'
                : 'Send to ' + MODELS[this.selectedModel].shortName;
        }

        var input = document.getElementById('messageInput');
        if (input) {
            input.placeholder = this.selectedModel === 'all'
                ? 'Ask all models the same question…'
                : 'Ask ' + MODELS[this.selectedModel].shortName + ' only…';
        }

        var grid = document.getElementById('responseGrid');
        if (grid) {
            grid.classList.toggle('is-single', this.selectedModel !== 'all');
        }

        MODEL_ORDER.forEach(function (key) {
            var panel = self.panels[key];
            var targeted = self.selectedModel === 'all' || self.selectedModel === key;
            panel.classList.toggle('is-target', targeted);
            panel.classList.toggle('is-dimmed', !targeted);
            panel.classList.toggle('is-mobile-active', key === self.mobileModel);
        });

        document.querySelectorAll('.mobile-model-tab').forEach(function (tab) {
            var active = tab.dataset.model === self.mobileModel;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });

        var menu = document.getElementById('modelMenu');
        if (menu) {
            menu.textContent = '';
            var allOption = this.createModelOption({
                key: 'all',
                name: 'All models',
                provider: 'Send one prompt to every model',
                monogram: 'M',
                accent: 'var(--accent)'
            }, this.selectedModel === 'all');
            menu.appendChild(allOption);
            MODEL_ORDER.forEach(function (key) {
                menu.appendChild(self.createModelOption(MODELS[key], self.selectedModel === key));
            });
        }
    };

    MultiMindWorkspace.prototype.toggleModelMenu = function () {
        if (this.menuOpen) {
            this.closeModelMenu();
        } else {
            this.openModelMenu();
        }
    };

    MultiMindWorkspace.prototype.openModelMenu = function () {
        var menu = document.getElementById('modelMenu');
        var button = document.getElementById('modelPickerBtn');
        if (!menu) return;
        menu.hidden = false;
        this.menuOpen = true;
        button.setAttribute('aria-expanded', 'true');
    };

    MultiMindWorkspace.prototype.closeModelMenu = function () {
        var menu = document.getElementById('modelMenu');
        var button = document.getElementById('modelPickerBtn');
        if (!menu || !this.menuOpen) return;
        menu.hidden = true;
        this.menuOpen = false;
        if (button) button.setAttribute('aria-expanded', 'false');
    };

    /* ----------------------------- sidebar ------------------------------ */

    MultiMindWorkspace.prototype.openSidebar = function () {
        var sidebar = document.getElementById('sidebar');
        var overlay = document.getElementById('sidebarOverlay');
        var openButton = document.getElementById('sidebarOpenBtn');
        sidebar.classList.add('is-open');
        overlay.classList.add('is-visible');
        if (openButton) openButton.setAttribute('aria-expanded', 'true');
    };

    MultiMindWorkspace.prototype.closeSidebar = function () {
        var sidebar = document.getElementById('sidebar');
        var overlay = document.getElementById('sidebarOverlay');
        var openButton = document.getElementById('sidebarOpenBtn');
        if (!sidebar.classList.contains('is-open')) return;
        sidebar.classList.remove('is-open');
        overlay.classList.remove('is-visible');
        if (openButton) openButton.setAttribute('aria-expanded', 'false');
    };

    /* ----------------------------- focus mode --------------------------- */

    MultiMindWorkspace.prototype.toggleFocusMode = function () {
        var shell = document.getElementById('workspaceShell');
        if (!shell) return;
        var active = shell.classList.toggle('is-focus');
        var button = document.getElementById('focusNavBtn');
        if (button) {
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
        this.closeSidebar();
        this.focusInput();
    };

    /* ----------------------------- maximize ----------------------------- */

    MultiMindWorkspace.prototype.toggleMaximize = function (key) {
        var panel = this.panels[key];
        if (!panel) return;
        if (panel.classList.contains('is-maximized')) {
            this.closeMaximized();
        } else {
            this.closeMaximized();
            panel.classList.add('is-maximized');
        }
    };

    MultiMindWorkspace.prototype.closeMaximized = function () {
        document.querySelectorAll('.model-panel.is-maximized').forEach(function (panel) {
            panel.classList.remove('is-maximized');
        });
    };

    /* ----------------------------- utilities ---------------------------- */

    MultiMindWorkspace.prototype.setProcessing = function (processing) {
        this.isProcessing = processing;
        var send = document.getElementById('sendButton');
        var enhance = document.getElementById('enhanceButton');
        if (send) send.disabled = processing;
        if (enhance) enhance.disabled = processing;
        var label = document.getElementById('sendButtonLabel');
        if (label) {
            if (processing) {
                label.textContent = 'Sending…';
            } else {
                label.textContent = this.selectedModel === 'all'
                    ? 'Send'
                    : 'Send to ' + MODELS[this.selectedModel].shortName;
            }
        }
    };

    MultiMindWorkspace.prototype.resizeInput = function () {
        var input = document.getElementById('messageInput');
        if (!input) return;
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 180) + 'px';
    };

    MultiMindWorkspace.prototype.focusInput = function () {
        var input = document.getElementById('messageInput');
        if (input) input.focus();
    };

    MultiMindWorkspace.prototype.copyLatest = function (key) {
        var text = this.lastResponses[key];
        if (!text) return;
        this.copyText(text, MODELS[key].shortName + ' response copied.');
    };

    MultiMindWorkspace.prototype.copyText = function (text, message) {
        var self = this;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text)
                .then(function () { self.notify(message, 'success'); })
                .catch(function () { self.fallbackCopy(text, message); });
        } else {
            this.fallbackCopy(text, message);
        }
    };

    MultiMindWorkspace.prototype.fallbackCopy = function (text, message) {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        area.select();
        var copied = false;
        try {
            copied = document.execCommand('copy');
        } catch (error) {
            copied = false;
        }
        document.body.removeChild(area);
        this.notify(copied ? message : 'Copying is not available in this browser.', copied ? 'success' : 'error');
    };

    MultiMindWorkspace.prototype.notify = function (message, type) {
        var container = document.getElementById('notifications');
        if (!container) return;

        var toast = document.createElement('div');
        toast.className = 'notification is-' + (type || 'info');
        toast.textContent = message;
        container.appendChild(toast);

        requestAnimationFrame(function () {
            toast.classList.add('is-visible');
        });

        setTimeout(function () {
            toast.classList.remove('is-visible');
            setTimeout(function () {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 220);
        }, 4200);
    };

    document.addEventListener('DOMContentLoaded', function () {
        try {
            window.multiMindWorkspace = new MultiMindWorkspace();
            window.multiMindWorkspace.init();
        } catch (error) {
            var grid = document.getElementById('responseGrid');
            if (grid) {
                var failure = document.createElement('p');
                failure.className = 'conversation-empty';
                failure.textContent = 'The workspace could not start. Reload the page to try again.';
                grid.appendChild(failure);
            }
            // Keep the console message free of prompts or credentials.
            console.error('MultiMind workspace failed to initialize:', error && error.message);
        }
    });
})();
