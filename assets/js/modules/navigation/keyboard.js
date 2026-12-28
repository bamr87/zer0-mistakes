// Feature: ZER0-009
/**
 * ===================================================================
 * KEYBOARD SHORTCUTS - Navigation Enhancements
 * ===================================================================
 * 
 * File: keyboard.js
 * Path: assets/js/modules/navigation/keyboard.js
 * Purpose: Keyboard shortcuts for navigation and accessibility
 * 
 * Default Shortcuts:
 * - [ : Navigate to previous section
 * - ] : Navigate to next section
 * - / : Focus search (when implemented)
 * - b : Toggle left sidebar
 * - t : Toggle TOC sidebar
 * - ? : Show keyboard shortcuts help modal (#zer0-shortcuts-modal)
 *
 * Turning them off (WCAG 2.1.4 Character Key Shortcuts):
 * - Site owner: `navigation.keyboard_shortcuts: false` in _config.yml. The
 *   handler is never installed and the help modal is not rendered.
 * - Visitor: the "Keyboard shortcuts" switch ([data-zer0-shortcuts-toggle],
 *   in Settings → Appearance and in the help modal) stores
 *   localStorage['zer0-shortcuts'] = 'off' | 'on'. The handler re-reads it
 *   on every keydown, so the switch applies without a reload; while off, no
 *   single-key shortcut acts or calls preventDefault().
 * 
 * Usage:
 *   import { KeyboardShortcuts } from './keyboard.js';
 *   const shortcuts = new KeyboardShortcuts();
 * 
 * ===================================================================
 */

import { config, isBelowBreakpoint, shortcutsEnabled, shortcutsSiteEnabled } from './config.js';

/**
 * Get all elements safely
 * @param {string} selector - CSS selector
 * @returns {NodeList}
 */
function getElements(selector) {
    try {
        return document.querySelectorAll(selector);
    } catch (error) {
        return [];
    }
}

export class KeyboardShortcuts {
    constructor() {
        if (!config.keyboard.enabled || !shortcutsSiteEnabled()) {
            console.log('KeyboardShortcuts: Disabled via config');
            return;
        }
        
        this.tocLinks = Array.from(getElements(config.selectors.tocLinks));
        this.currentIndex = -1;
        this._boundHandler = this._handleKeydown.bind(this);
        
        this._init();
    }

    /**
     * Initialize keyboard event listeners
     * @private
     */
    _init() {
        document.addEventListener('keydown', this._boundHandler);
        this._bindToggles();
        console.log('KeyboardShortcuts: Initialized');
    }

    /**
     * Wire every "Keyboard shortcuts" switch ([data-zer0-shortcuts-toggle]):
     * reflect the stored choice, persist changes, keep the switches in sync.
     * @private
     */
    _bindToggles() {
        this._toggles = Array.from(getElements('[data-zer0-shortcuts-toggle]'));
        const on = shortcutsEnabled();
        this._toggles.forEach((input) => {
            input.checked = on;
            input.addEventListener('change', () => this.setEnabled(input.checked));
        });
    }

    /**
     * Turn single-key shortcuts on or off for this visitor (persisted).
     * @param {boolean} on
     */
    setEnabled(on) {
        try {
            localStorage.setItem(config.keyboard.storageKey, on ? 'on' : 'off');
        } catch (error) {
            console.warn('KeyboardShortcuts: could not persist preference', error);
        }
        (this._toggles || []).forEach((input) => { input.checked = on; });
        document.dispatchEvent(new CustomEvent('navigation:shortcutsChange', {
            detail: { enabled: on }
        }));
    }

    /**
     * Handle keydown events
     * @private
     * @param {KeyboardEvent} event
     */
    _handleKeydown(event) {
        // Visitor switched single-key shortcuts off: take no action and leave
        // the key to the browser / assistive technology.
        if (!shortcutsEnabled()) {
            return;
        }

        // Ignore if user is typing in an input.
        // Guard with typeof check: when the listener fires for a synthetic
        // event dispatched on `document`, `event.target` is the Document
        // node, which does not implement `.matches()` and would throw a
        // TypeError that swallows the rest of the handler.
        const target = event.target;
        if (target && typeof target.matches === 'function' &&
            target.matches('input, textarea, select, [contenteditable="true"]')) {
            return;
        }

        const { keys } = config.keyboard;

        switch(event.key) {
            case keys.previousSection:
                event.preventDefault();
                this._navigatePrevious();
                break;
                
            case keys.nextSection:
                event.preventDefault();
                this._navigateNext();
                break;
                
            case keys.search:
                event.preventDefault();
                this._focusSearch();
                break;
                
            case keys.toggleSidebar:
                // Only handle if not typing
                if (!event.ctrlKey && !event.metaKey && !event.altKey) {
                    event.preventDefault();
                    this._toggleSidebar();
                }
                break;
                
            case keys.toggleToc:
                // Only handle if not typing
                if (!event.ctrlKey && !event.metaKey && !event.altKey) {
                    event.preventDefault();
                    this._toggleToc();
                }
                break;
            default:
                // `?` (Shift+/) must be checked BEFORE the Slash fallback,
                // otherwise Shift+/ would focus the search input instead of
                // opening the help modal (event.code === 'Slash' is true for
                // both unshifted '/' and shifted '?').
                if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
                    const modalEl = document.getElementById('zer0-shortcuts-modal');
                    if (modalEl && window.bootstrap && window.bootstrap.Modal) {
                        event.preventDefault();
                        window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
                    }
                } else if (event.code === 'Slash' && !event.shiftKey && keys.search === '/') {
                    event.preventDefault();
                    this._focusSearch();
                }
        }
    }

    /**
     * Navigate to previous section
     * @private
     */
    _navigatePrevious() {
        this._updateCurrentIndex();

        if (this.currentIndex > 0) {
            this.currentIndex--;
            this._navigateToIndex(this.currentIndex);
        }
    }

    /**
     * Navigate to next section
     * @private
     */
    _navigateNext() {
        this._updateCurrentIndex();

        if (this.currentIndex < this.tocLinks.length - 1) {
            this.currentIndex++;
            this._navigateToIndex(this.currentIndex);
        }
    }

    /**
     * Update current index based on active link
     * @private
     */
    _updateCurrentIndex() {
        const activeLink = document.querySelector(`${config.selectors.tocLinks}.active`);
        if (activeLink) {
            this.currentIndex = this.tocLinks.indexOf(activeLink);
        }
    }

    /**
     * Navigate to a specific index
     * @private
     * @param {number} index
     */
    _navigateToIndex(index) {
        const link = this.tocLinks[index];
        if (link) {
            link.click();
            
            // Dispatch event for tracking
            document.dispatchEvent(new CustomEvent('navigation:keyboardNav', {
                detail: { 
                    direction: index > this.currentIndex ? 'next' : 'previous',
                    index: index
                }
            }));
        }
    }

    /**
     * Focus search input
     * @private
     */
    _focusSearch() {
        const searchInput = document.querySelector('#search-input, [data-search-input]');
        const searchModal = searchInput?.closest('.modal');
        const modalVisible = searchModal?.classList.contains('show');

        if (searchInput && (!searchModal || modalVisible)) {
            searchInput.focus();
        } else {
            // Dispatch event so other modules can handle
            document.dispatchEvent(new CustomEvent('navigation:searchRequest'));
        }
    }

    /**
     * Toggle left sidebar
     * @private
     */
    _toggleSidebar() {
        const sidebarVisibility = window.zer0Navigation?.getModule('sidebarVisibility');
        if (sidebarVisibility) {
            sidebarVisibility.toggle();

            document.dispatchEvent(new CustomEvent('navigation:sidebarToggle', {
                detail: { sidebar: 'left' }
            }));
            return;
        }

        const sidebar = document.querySelector(config.selectors.leftSidebar);
        if (sidebar && typeof bootstrap !== 'undefined') {
            const bsOffcanvas = bootstrap.Offcanvas.getOrCreateInstance(sidebar);
            bsOffcanvas.toggle();
            
            document.dispatchEvent(new CustomEvent('navigation:sidebarToggle', {
                detail: { sidebar: 'left' }
            }));
        }
    }

    /**
     * Toggle TOC sidebar
     * @private
     */
    _toggleToc() {
        const tocVisibility = window.zer0Navigation?.getModule('tocVisibility');
        if (tocVisibility) {
            tocVisibility.toggle();

            document.dispatchEvent(new CustomEvent('navigation:sidebarToggle', {
                detail: { sidebar: 'toc' }
            }));
            return;
        }

        const toc = document.querySelector(config.selectors.rightSidebar);
        if (toc && typeof bootstrap !== 'undefined') {
            const bsOffcanvas = bootstrap.Offcanvas.getOrCreateInstance(toc);
            bsOffcanvas.toggle();

            document.dispatchEvent(new CustomEvent('navigation:sidebarToggle', {
                detail: { sidebar: 'toc' }
            }));
        }
    }

    /**
     * Get available shortcuts for help display
     * @returns {Object} Map of key to description
     */
    getShortcuts() {
        const { keys } = config.keyboard;
        return {
            [keys.previousSection]: 'Previous section',
            [keys.nextSection]: 'Next section',
            [keys.search]: 'Focus search',
            [keys.toggleSidebar]: 'Toggle sidebar',
            [keys.toggleToc]: 'Toggle table of contents'
        };
    }

    /**
     * Cleanup event listeners
     */
    destroy() {
        document.removeEventListener('keydown', this._boundHandler);
        console.log('KeyboardShortcuts: Destroyed');
    }
}

export default KeyboardShortcuts;
