// Feature: ZER0-032
/**
 * Search Modal Controller
 * - Opens modal on navigation:searchRequest event ("/" shortcut)
 * - Focuses search input on open
 * - Mutually exclusive with Settings (#info-section offcanvas) and cookie settings modal so Bootstrap
 *   does not stack multiple backdrop layers (search vs Settings conflict).
 */
(function() {
    'use strict';

    /** Mirrors shortcutsEnabled() in modules/navigation/config.js (classic script, no import). */
    function singleKeyShortcutsOn() {
        if (document.documentElement.getAttribute('data-zer0-shortcuts') === 'false') return false;
        try {
            return localStorage.getItem('zer0-shortcuts') !== 'off';
        } catch (e) {
            return true;
        }
    }

    /**
     * If modal is visible, hide it and run next() on hidden.bs.modal; else run next() now.
     */
    function afterModalClosed(modalEl, next) {
        if (!modalEl || typeof bootstrap === 'undefined') {
            next();
            return;
        }
        if (!modalEl.classList.contains('show')) {
            next();
            return;
        }
        const inst = bootstrap.Modal.getInstance(modalEl);
        if (!inst) {
            next();
            return;
        }
        modalEl.addEventListener('hidden.bs.modal', next, { once: true });
        inst.hide();
    }

    /**
     * If offcanvas is visible, hide it and run next() on hidden.bs.offcanvas; else run next() now.
     */
    function afterOffcanvasClosed(offcanvasEl, next) {
        if (!offcanvasEl || typeof bootstrap === 'undefined') {
            next();
            return;
        }
        if (!offcanvasEl.classList.contains('show')) {
            next();
            return;
        }
        const inst = bootstrap.Offcanvas.getInstance(offcanvasEl);
        if (!inst) {
            next();
            return;
        }
        offcanvasEl.addEventListener('hidden.bs.offcanvas', next, { once: true });
        inst.hide();
    }

    function initSearchModal() {
        const modalEl = document.getElementById('siteSearchModal');
        if (!modalEl) return;

        const searchInput = modalEl.querySelector('[data-search-input]');
        const searchForm = modalEl.querySelector('[data-search-form]');
        const resultsContainer = modalEl.querySelector('[data-search-results]');
        const emptyState = modalEl.querySelector('[data-search-empty]');
        // Visually-hidden aria-live region. Announces a COUNT, not the results
        // themselves — see the rationale in components/search-modal.html.
        const statusRegion = modalEl.querySelector('[data-search-status]');
        const searchIndexUrl = new URL('/search.json', window.location.origin);
        let searchIndex = null;
        let searchIndexPromise = null;
        let searchIndexAvailable = true;
        let searchTimeout = null;

        const showSearchModal = () => {
            if (typeof bootstrap === 'undefined') return;
            bootstrap.Modal.getOrCreateInstance(modalEl).show();
        };

        // Where focus goes when the modal closes. Bootstrap only restores
        // focus for data-bs-toggle triggers, and this modal is opened from
        // code ("/", Ctrl/Cmd+K, the toggle's click handler), so on Escape
        // focus used to fall back to <body> (WCAG 2.4.3 Focus Order).
        let returnFocusTo = null;

        const isVisible = (el) => !!el && el.isConnected && el.getClientRects().length > 0;

        const rememberOpener = (preferred) => {
            const active = document.activeElement;
            if (preferred && isVisible(preferred)) {
                returnFocusTo = preferred;
            } else if (active && active !== document.body && !modalEl.contains(active) && isVisible(active)) {
                returnFocusTo = active;
            } else {
                // Opened from the keyboard with nothing focused: return to
                // the visible Search button, the control that owns the dialog.
                returnFocusTo = Array.from(document.querySelectorAll('[data-search-toggle]')).find(isVisible) || null;
            }
        };

        const openModal = (preferredOpener) => {
            if (typeof bootstrap === 'undefined') return;
            if (!modalEl.classList.contains('show')) {
                rememberOpener(preferredOpener instanceof Element ? preferredOpener : null);
            }
            const cookieEl = document.getElementById('cookieSettingsModal');
            const infoEl = document.getElementById('info-section');
            const drawerEl = document.getElementById('zer0UnifiedDrawer');
            afterModalClosed(cookieEl, () => {
                afterOffcanvasClosed(infoEl, () => {
                    afterOffcanvasClosed(drawerEl, showSearchModal);
                });
            });
        };

        const infoSectionEl = document.getElementById('info-section');
        if (infoSectionEl) {
            infoSectionEl.addEventListener(
                'show.bs.offcanvas',
                (e) => {
                    if (!modalEl.classList.contains('show')) return;
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    afterModalClosed(modalEl, () => {
                        bootstrap.Offcanvas.getOrCreateInstance(infoSectionEl).show();
                    });
                },
                true,
            );
        }

        // Open modal when keyboard shortcut requests search
        document.addEventListener('navigation:searchRequest', () => openModal());

        // Open modal when clicking a search toggle button
        document.querySelectorAll('[data-search-toggle]').forEach((button) => {
            button.addEventListener('click', (event) => {
                event.preventDefault();
                openModal(button);
            });
        });

        // Hover hints ship as "Ctrl+K" in the markup; swap to the macOS glyph
        // so the affordance matches the key the visitor actually has.
        if (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) {
            document.querySelectorAll('[data-search-toggle]').forEach((button) => {
                if (button.title) {
                    button.title = button.title.replace(/Ctrl\+K/i, '⌘K');
                }
            });
        }

        // Fallback keyboard shortcut ("/" or Cmd/Ctrl+K) in case other modules are unavailable
        document.addEventListener('keydown', (event) => {
            if (event.target.matches('input, textarea, select, [contenteditable="true"]')) {
                return;
            }
            // "/" is a single-character shortcut (WCAG 2.1.4): honour the
            // site/visitor switch (see modules/navigation/config.js). The
            // Cmd/Ctrl+K chord carries a modifier and stays available.
            const isSearchSlash = (event.key === '/' || event.code === 'Slash') && singleKeyShortcutsOn();
            const isSearchShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
            if (isSearchSlash || isSearchShortcut) {
                event.preventDefault();
                openModal();
            }
        });

        // Ensure focus on input once modal is shown
        modalEl.addEventListener('shown.bs.modal', () => {
            if (searchInput) {
                searchInput.focus();
                searchInput.select();
            }
            if (searchInput && searchInput.value.trim()) {
                triggerSearch();
            }
        });

        // Clear input when modal closes
        modalEl.addEventListener('hidden.bs.modal', () => {
            if (searchInput) {
                searchInput.value = '';
            }
            clearResults();
            // Only restore focus if nothing else claimed it (e.g. a result
            // link navigating away, or the info-section offcanvas opening).
            const target = returnFocusTo;
            returnFocusTo = null;
            const active = document.activeElement;
            if (target && isVisible(target) && (!active || active === document.body || modalEl.contains(active))) {
                try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
            }
        });

        // Prevent empty submissions, and keep submissions in-modal when the
        // /sitemap/ target isn't published (remote-theme consumers) so the
        // form's no-JS action doesn't navigate to a 404.
        if (searchForm && searchInput) {
            searchForm.addEventListener('submit', (event) => {
                if (!searchInput.value.trim()) {
                    event.preventDefault();
                    searchInput.focus();
                    return;
                }
                // The index load is what tells us whether /sitemap/ exists. If it
                // hasn't resolved yet, hold the navigation, then either render
                // in-modal (no sitemap) or submit to /sitemap/ (sitemap present).
                event.preventDefault();
                loadSearchIndex().then(() => {
                    if (searchIndexAvailable) {
                        searchForm.submit();
                    } else {
                        triggerSearch();
                    }
                });
            });
        }

        if (searchInput) {
            searchInput.addEventListener('input', () => {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => triggerSearch(), 200);
            });
        }

        /** Announce to screen readers. Guarded: the region is markup the theme
         *  ships, but a consumer shadowing search-modal.html may not have it. */
        function announce(message) {
            if (!statusRegion) return;
            // Re-assigning the identical string is a no-op for most screen
            // readers, so clear first when the message has not changed —
            // otherwise "No results found." stays silent as the user keeps
            // typing characters that all miss.
            if (statusRegion.textContent === message) statusRegion.textContent = '';
            statusRegion.textContent = message;
        }

        function clearResults() {
            if (!resultsContainer) return;
            resultsContainer.innerHTML = '';
            if (emptyState) {
                emptyState.textContent = 'Start typing to see results.';
                emptyState.classList.remove('d-none');
                resultsContainer.appendChild(emptyState);
            }
        }

        function renderResults(items, query) {
            if (!resultsContainer) return;
            resultsContainer.innerHTML = '';

            if (!query) {
                clearResults();
                // Silence on an emptied box: the user cleared it deliberately
                // and does not need telling.
                if (statusRegion) statusRegion.textContent = '';
                return;
            }

            if (!items.length) {
                const empty = document.createElement('div');
                empty.className = 'text-muted small';
                // Distinguish "the index couldn't be loaded" from "no matches",
                // so search degrades clearly where /search.json isn't published.
                empty.textContent = searchIndexAvailable
                    ? 'No results found.'
                    : 'Search is unavailable on this site.';
                resultsContainer.appendChild(empty);
                announce(empty.textContent);
                return;
            }

            const list = document.createElement('div');
            list.className = 'list-group';

            // Announce the count, not the results. `shown` is what the user can
            // actually reach in the list; when the index matched more than that
            // say so, or "8 results" for a 40-match query would be a lie.
            const shown = Math.min(items.length, 8);
            const suffix = items.length > shown ? ` of ${items.length}` : '';
            announce(`${shown}${suffix} result${shown === 1 ? '' : 's'} for ${query}`);

            items.slice(0, 8).forEach((item) => {
                const link = document.createElement('a');
                link.className = 'list-group-item list-group-item-action';
                link.href = item.url;

                const title = document.createElement('div');
                title.className = 'fw-semibold';
                title.innerHTML = highlightText(item.title || 'Untitled', query);
                link.appendChild(title);

                const snippet = buildSnippet(item, query);
                if (snippet) {
                    const desc = document.createElement('div');
                    desc.className = 'small text-muted';
                    desc.innerHTML = highlightText(snippet, query);
                    link.appendChild(desc);
                }

                list.appendChild(link);
            });

            resultsContainer.appendChild(list);

            // The "view all" target (/sitemap/) ships from the same plugin-only
            // generator as /search.json; only offer it when the index loaded, so
            // remote-theme consumers without it aren't sent to a 404.
            if (searchIndexAvailable) {
                const viewAll = document.createElement('a');
                viewAll.className = 'd-block mt-2 small';
                viewAll.href = `/sitemap/?q=${encodeURIComponent(query)}`;
                viewAll.textContent = 'View all results';
                resultsContainer.appendChild(viewAll);
            }
        }

        function escapeHtml(value) {
            // Use the browser's built-in text escaping via DOM API
            // instead of manual regex replacement chains (more secure, handles all edge cases)
            const div = document.createElement('div');
            div.textContent = String(value);
            return div.innerHTML;
        }

        function highlightText(text, query) {
            if (!query) return escapeHtml(text);
            const escaped = escapeHtml(text);
            const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(`(${escapedQuery})`, 'ig');
            return escaped.replace(regex, '<mark>$1</mark>');
        }

        function buildSnippet(item, query) {
            const description = item.description || '';
            const content = item.content || '';
            if (!description && !content) return '';

            const lowerQuery = query.toLowerCase();
            const lowerContent = content.toLowerCase();
            const lowerDescription = description.toLowerCase();

            let sourceText = content;
            let index = lowerContent.indexOf(lowerQuery);

            if (index === -1 && description) {
                sourceText = description;
                index = lowerDescription.indexOf(lowerQuery);
            }

            if (index === -1) {
                const fallback = content || description;
                return fallback.length > 140 ? `${fallback.slice(0, 140)}...` : fallback;
            }

            const start = Math.max(0, index - 60);
            const end = Math.min(sourceText.length, index + 80);
            const prefix = start > 0 ? '... ' : '';
            const suffix = end < sourceText.length ? ' ...' : '';
            return `${prefix}${sourceText.slice(start, end)}${suffix}`;
        }

        function loadSearchIndex() {
            if (searchIndex) return Promise.resolve(searchIndex);
            if (!searchIndexPromise) {
                searchIndexPromise = fetch(searchIndexUrl.toString())
                    .then((response) => {
                        // A missing /search.json (e.g. a remote-theme GitHub Pages
                        // consumer where the plugin-only generator never ran) is not
                        // an empty index — record it so the UI can degrade clearly.
                        if (!response.ok) {
                            searchIndexAvailable = false;
                            return [];
                        }
                        return response.json();
                    })
                    .then((data) => {
                        searchIndex = Array.isArray(data) ? data : [];
                        return searchIndex;
                    })
                    .catch(() => {
                        searchIndexAvailable = false;
                        return [];
                    });
            }
            return searchIndexPromise;
        }

        function triggerSearch() {
            if (!searchInput) return;
            const query = searchInput.value.trim().toLowerCase();

            if (!query) {
                renderResults([], '');
                return;
            }

            loadSearchIndex().then((index) => {
                const matches = index.filter((item) => {
                    const title = (item.title || '').toLowerCase();
                    const description = (item.description || '').toLowerCase();
                    const content = (item.content || '').toLowerCase();
                    return title.includes(query) || description.includes(query) || content.includes(query);
                });

                renderResults(matches, query);
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSearchModal);
    } else {
        initSearchModal();
    }
})();
