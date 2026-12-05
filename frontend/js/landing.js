/* MultiMind landing page behaviour.
 *
 * Dependency-free enhancements:
 *   - sticky header state
 *   - accessible mobile navigation
 *   - scroll reveal (disabled for reduced motion)
 *   - one FAQ item open at a time
 *   - current year in the footer
 *   - animated, illustrative comparison demo in the hero
 *
 * The hero demo is a visual product demonstration built with sample content.
 * It never makes a network request and is labelled as a product preview.
 */

(function () {
    'use strict';

    var header = document.getElementById('siteHeader');
    var menuToggle = document.getElementById('menuToggle');
    var siteNav = document.getElementById('siteNav');
    var prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    /* Sticky header ------------------------------------------------------- */

    function updateHeader() {
        if (!header) return;
        header.classList.toggle('is-scrolled', window.scrollY > 12);
    }

    updateHeader();
    window.addEventListener('scroll', updateHeader, { passive: true });

    /* Mobile navigation --------------------------------------------------- */

    function setMenu(open) {
        if (!menuToggle || !siteNav) return;
        siteNav.classList.toggle('is-open', open);
        menuToggle.classList.toggle('is-open', open);
        menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }

    if (menuToggle && siteNav) {
        menuToggle.addEventListener('click', function () {
            setMenu(!siteNav.classList.contains('is-open'));
        });

        siteNav.addEventListener('click', function (event) {
            if (event.target.closest('a')) setMenu(false);
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') setMenu(false);
        });

        window.addEventListener('resize', function () {
            if (window.innerWidth > 900) setMenu(false);
        });
    }

    /* Smooth scrolling for in-page links ---------------------------------- */

    document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
        anchor.addEventListener('click', function (event) {
            var hash = anchor.getAttribute('href');
            if (!hash || hash === '#') return;

            var target = document.querySelector(hash);
            if (!target) return;

            event.preventDefault();
            target.scrollIntoView({
                behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
                block: 'start'
            });

            if (history.replaceState) history.replaceState(null, '', hash);
        });
    });

    /* Scroll reveal ------------------------------------------------------- */

    var revealItems = document.querySelectorAll('.reveal');

    if (prefersReducedMotion.matches || !('IntersectionObserver' in window)) {
        revealItems.forEach(function (item) {
            item.classList.add('is-visible');
        });
    } else {
        var revealObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-visible');
                revealObserver.unobserve(entry.target);
            });
        }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

        revealItems.forEach(function (item) {
            revealObserver.observe(item);
        });
    }

    /* FAQ ----------------------------------------------------------------- */

    var faqItems = document.querySelectorAll('.faq-list details');
    faqItems.forEach(function (item) {
        item.addEventListener('toggle', function () {
            if (!item.open) return;
            faqItems.forEach(function (other) {
                if (other !== item) other.open = false;
            });
        });
    });

    /* Hero demonstration -------------------------------------------------- */

    var heroDemo = document.getElementById('heroDemo');

    if (heroDemo) {
        initHeroDemo(heroDemo);
    }

    function initHeroDemo(root) {
        var typed = document.getElementById('demoTyped');
        var status = document.getElementById('demoStatus');
        var send = document.getElementById('demoSend');
        var grid = document.getElementById('demoGrid');
        var empty = document.getElementById('demoEmpty');
        var done = document.getElementById('demoDone');
        var panels = Array.prototype.slice.call(root.querySelectorAll('[data-demo-panel]'));

        if (!typed || !status || !grid || !panels.length) return;

        var prompt = 'Explain vector databases for a product manager, with one practical example.';

        var sample = {
            gemini: {
                think: 420,
                speed: 30,
                time: '2.4s',
                text: 'Vector databases store the meaning of text as embeddings, so search finds close ideas instead of exact words. Example: support search that surfaces "locked out of my account" for "can\u2019t reset password."'
            },
            deepseek: {
                think: 680,
                speed: 34,
                time: '3.1s',
                text: 'They index embeddings and rank items by similarity at scale. For a PM: a docs assistant can retrieve the three most relevant help articles before the model writes its answer.'
            },
            gptoss: {
                think: 340,
                speed: 28,
                time: '2.8s',
                text: 'Embed documents once, then query with a vector for nearest neighbours. Product search benefits: "quiet laptop for travel" finds the right devices without those exact keywords.'
            },
            llama: {
                think: 820,
                speed: 32,
                time: '2.6s',
                text: 'Think of a library organised by meaning. Related ideas sit near each other in vector space. Example: an onboarding copilot finds the right policy page even when the question is phrased differently.'
            }
        };

        var cycle = 0;
        var timers = [];
        var isRunning = false;
        var doneCount = 0;
        var inView = true;

        function setStatus(text, state) {
            status.textContent = '';
            var dot = document.createElement('i');
            status.appendChild(dot);
            status.appendChild(document.createTextNode(' ' + text));
            status.className = 'demo-status' + (state ? ' ' + state : '');
        }

        function clearTimers() {
            timers.forEach(function (timer) {
                clearTimeout(timer);
            });
            timers = [];
        }

        function reset() {
            typed.textContent = '';
            grid.classList.remove('is-active');
            empty.classList.remove('is-hidden');
            done.classList.remove('is-visible');
            root.classList.remove('is-complete', 'is-resetting');
            send.classList.remove('is-sending', 'is-sent');
            setStatus('Ready', '');
            doneCount = 0;

            panels.forEach(function (panel) {
                panel.classList.remove('is-loading', 'is-streaming', 'is-done');
                var text = panel.querySelector('.panel-text');
                var loading = panel.querySelector('.panel-loading');
                var state = panel.querySelector('.panel-state');
                if (text) text.textContent = '';
                if (loading) loading.hidden = false;
                if (state) state.textContent = 'Thinking';
            });
        }

        function pause() {
            isRunning = false;
            cycle += 1;
            clearTimers();
        }

        function fillStatic() {
            pause();
            reset();
            typed.textContent = prompt;
            empty.classList.add('is-hidden');
            grid.classList.add('is-active');
            done.classList.add('is-visible');
            root.classList.add('is-complete');
            setStatus('Comparison complete', 'is-complete');

            panels.forEach(function (panel) {
                var item = sample[panel.dataset.demoPanel];
                var text = panel.querySelector('.panel-text');
                var loading = panel.querySelector('.panel-loading');
                var state = panel.querySelector('.panel-state');
                panel.classList.remove('is-loading', 'is-streaming');
                panel.classList.add('is-done');
                if (text) text.textContent = item ? item.text : '';
                if (loading) loading.hidden = true;
                if (state) state.textContent = item ? item.time : 'Done';
            });
        }

        function start() {
            if (prefersReducedMotion.matches) {
                fillStatic();
                return;
            }

            isRunning = true;
            cycle += 1;
            clearTimers();
            reset();

            var current = cycle;

            function later(fn, ms) {
                timers.push(window.setTimeout(function () {
                    if (current !== cycle) return;
                    fn();
                }, ms));
            }

            function finishPanel(panel, item) {
                panel.classList.remove('is-streaming');
                panel.classList.add('is-done');
                var state = panel.querySelector('.panel-state');
                if (state) state.textContent = item.time;
                doneCount += 1;

                if (doneCount === panels.length) {
                    later(function () {
                        setStatus('Comparison complete', 'is-complete');
                        done.classList.add('is-visible');
                        root.classList.add('is-complete');
                        later(function () {
                            root.classList.add('is-resetting');
                            later(function () {
                                root.classList.remove('is-resetting');
                                start();
                            }, 420);
                        }, 3800);
                    }, 340);
                }
            }

            function streamPanel(panel, item, delay) {
                var textEl = panel.querySelector('.panel-text');
                var loading = panel.querySelector('.panel-loading');
                var state = panel.querySelector('.panel-state');

                panel.classList.add('is-loading');
                if (state) state.textContent = 'Thinking';

                later(function () {
                    panel.classList.remove('is-loading');
                    panel.classList.add('is-streaming');
                    if (state) state.textContent = 'Writing';
                    if (loading) loading.hidden = true;

                    var words = item.text.split(' ');
                    var index = 0;

                    function writeWord() {
                        if (!textEl) {
                            finishPanel(panel, item);
                            return;
                        }
                        index += 1;
                        textEl.textContent = words.slice(0, index).join(' ');
                        if (index >= words.length) {
                            finishPanel(panel, item);
                            return;
                        }
                        later(writeWord, item.speed + (index % 3) * 9);
                    }

                    later(writeWord, 40);
                }, delay + item.think);
            }

            function typePrompt(index) {
                typed.textContent = prompt.slice(0, index);
                if (index < prompt.length) {
                    later(function () {
                        typePrompt(index + 1);
                    }, index < 8 ? 46 : 16 + (index % 4) * 5);
                    return;
                }

                later(function () {
                    send.classList.add('is-sending');
                    setStatus('Sending to 4 models', 'is-busy');

                    later(function () {
                        send.classList.remove('is-sending');
                        send.classList.add('is-sent');
                        grid.classList.add('is-active');
                        empty.classList.add('is-hidden');
                        setStatus('4 models responding', 'is-busy');

                        panels.forEach(function (panel, panelIndex) {
                            var item = sample[panel.dataset.demoPanel];
                            if (!item) return;
                            streamPanel(panel, item, panelIndex * 260);
                        });
                    }, 430);
                }, 620);
            }

            later(function () {
                typePrompt(0);
            }, 240);
        }

        if (prefersReducedMotion.matches) {
            fillStatic();
        } else {
            reset();
            start();

            if ('IntersectionObserver' in window) {
                var demoObserver = new IntersectionObserver(function (entries) {
                    var entry = entries[0];
                    inView = entry.isIntersecting;
                    if (!inView) {
                        pause();
                    } else if (!isRunning) {
                        start();
                    }
                }, { threshold: 0.06 });
                demoObserver.observe(root);
            }
        }

        function onMotionChange() {
            if (prefersReducedMotion.matches) {
                fillStatic();
            } else if (inView) {
                start();
            }
        }

        if (prefersReducedMotion.addEventListener) {
            prefersReducedMotion.addEventListener('change', onMotionChange);
        } else if (prefersReducedMotion.addListener) {
            prefersReducedMotion.addListener(onMotionChange);
        }

        document.addEventListener('visibilitychange', function () {
            if (document.hidden) {
                pause();
            } else if (inView && !prefersReducedMotion.matches) {
                start();
            }
        });
    }

    /* Footer year --------------------------------------------------------- */

    var year = document.getElementById('currentYear');
    if (year) year.textContent = String(new Date().getFullYear());
})();
