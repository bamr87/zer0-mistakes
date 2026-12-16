/**
 * ===================================================================
 * NAVIGATION CONFIG - Shared Configuration for Navigation Modules
 * ===================================================================
 * 
 * File: config.js
 * Path: assets/js/modules/navigation/config.js
 * Purpose: Centralized configuration for all navigation modules
 * 
 * Usage:
 *   import { config } from './config.js';
 *   const toc = document.querySelector(config.selectors.toc);
 * 
 * ===================================================================
 */

export const config = {
    // ===================================================================
    // DOM SELECTORS
    // ===================================================================
    selectors: {
        // Table of Contents
        toc: '#TableOfContents',
        tocLinks: '#TableOfContents a',
        tocContainer: '.bd-toc .offcanvas-body',
        tocWrapper: '.bd-toc',
        tocFab: '.bd-toc-fab',
        tocVisibilityToggle: '.bd-toc-visibility-toggle',
        mainArea: '.bd-main',
        
        // Sidebars
        docsLayout: '.bd-layout',
        sidebarWrapper: '.bd-sidebar',
        sidebarFab: '.bd-sidebar-fab',
        sidebarVisibilityToggle: '.bd-sidebar-visibility-toggle',
        leftSidebar: '#bdSidebar',
        rightSidebar: '#tocContents',
        
        // Content areas
        mainContent: '.bd-content',
        
        // Navigation elements
        navTree: '.nav-tree',
        navTreeToggle: '[data-nav-toggle]',
        
        // Offcanvas
        offcanvas: '.offcanvas'
    },

    // ===================================================================
    // SCROLL SPY SETTINGS
    // ===================================================================
    scrollSpy: {
        // Reading line: distance (px) below the top of the viewport at which a
        // heading becomes the "current" one. `null` derives it from the
        // document's `scroll-padding-top` so the highlight matches where
        // anchor navigation parks a heading; set a number to pin it.
        offset: null,

        // Slack (px) when comparing a heading against the reading line and
        // when detecting the bottom of the page.
        tolerance: 4
    },

    // ===================================================================
    // SMOOTH SCROLL SETTINGS
    // ===================================================================
    smoothScroll: {
        // Offset for fixed headers when scrolling to anchor
        offset: 80,
        
        // Scroll behavior
        behavior: 'smooth'
    },

    // ===================================================================
    // KEYBOARD SHORTCUTS
    // ===================================================================
    keyboard: {
        // Enable/disable keyboard shortcuts in code. The site owner turns them
        // off with `navigation.keyboard_shortcuts: false` (rendered as
        // <html data-zer0-shortcuts="false">) and a visitor with the
        // "Keyboard shortcuts" switch (localStorage['zer0-shortcuts']);
        // see shortcutsEnabled() below. WCAG 2.1.4 Character Key Shortcuts.
        enabled: true,

        // localStorage key holding the visitor's choice: 'on' | 'off'
        storageKey: 'zer0-shortcuts',
        
        // Key mappings
        keys: {
            previousSection: '[',
            nextSection: ']',
            search: '/',
            toggleSidebar: 'b',
            toggleToc: 't'
        }
    },

    // ===================================================================
    // SWIPE GESTURES
    // ===================================================================
    gestures: {
        // Enable/disable swipe gestures
        enabled: true,
        
        // Minimum distance (px) for swipe to register
        threshold: 50,
        
        // Edge detection zone (px) for sidebar swipes
        edgeZone: 50
    },

    // ===================================================================
    // SIDEBAR STATE PERSISTENCE
    // ===================================================================
    state: {
        // localStorage key prefix
        storagePrefix: 'zer0-nav-',
        
        // Keys for different state values
        keys: {
            expandedNodes: 'expanded-nodes',
            sidebarOpen: 'sidebar-open',
            tocOpen: 'toc-open',
            tocVisible: 'toc-visible',
            sidebarVisible: 'sidebar-visible'
        }
    },

    // ===================================================================
    // DEBOUNCE/THROTTLE TIMINGS
    // ===================================================================
    timing: {
        debounceDelay: 100,
        scrollDebounce: 50
    },

    // ===================================================================
    // BREAKPOINTS (match Bootstrap 5 and _sass/tokens/_breakpoints.scss)
    // ===================================================================
    // Defaults mirror the --zer0-bp-* CSS custom properties. At runtime
    // `syncBreakpointsFromCss()` reads the live --zer0-bp-* values from
    // :root so a fork can override breakpoints in a single place (the
    // SCSS token file) and JS picks them up automatically.
    breakpoints: {
        sm: 576,
        md: 768,
        lg: 992,
        xl: 1200,
        xxl: 1400
    }
};

/**
 * Read --zer0-bp-* CSS custom properties from :root and write them back to
 * `config.breakpoints`. Falls back to the default values if a token is not
 * defined (e.g. main.css hasn't loaded yet).
 */
export function syncBreakpointsFromCss() {
    if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return;
    const root = document.documentElement;
    const styles = getComputedStyle(root);
    ['sm', 'md', 'lg', 'xl', 'xxl'].forEach((bp) => {
        const raw = styles.getPropertyValue(`--zer0-bp-${bp}`).trim();
        if (!raw) return;
        const parsed = parseInt(raw, 10);
        if (Number.isFinite(parsed)) config.breakpoints[bp] = parsed;
    });
}

/**
 * Check if viewport is below a breakpoint
 * @param {string} breakpoint - Breakpoint name (sm, md, lg, xl, xxl)
 * @returns {boolean}
 */
export function isBelowBreakpoint(breakpoint) {
    return window.innerWidth < config.breakpoints[breakpoint];
}

/**
 * Check if viewport is at or above a breakpoint
 * @param {string} breakpoint - Breakpoint name (sm, md, lg, xl, xxl)
 * @returns {boolean}
 */
export function isAtOrAboveBreakpoint(breakpoint) {
    return window.innerWidth >= config.breakpoints[breakpoint];
}

/**
 * True unless the site owner turned single-key shortcuts off
 * (`navigation.keyboard_shortcuts: false` → <html data-zer0-shortcuts="false">).
 * @returns {boolean}
 */
export function shortcutsSiteEnabled() {
    return document.documentElement.getAttribute('data-zer0-shortcuts') !== 'false';
}

/**
 * True when single-key shortcuts should act right now: the site allows them
 * and the visitor has not switched them off. Read on every keydown so the
 * Settings / shortcuts-modal switch takes effect without a reload.
 * @returns {boolean}
 */
export function shortcutsEnabled() {
    if (!config.keyboard.enabled || !shortcutsSiteEnabled()) return false;
    try {
        return localStorage.getItem(config.keyboard.storageKey) !== 'off';
    } catch (error) {
        // Storage blocked (privacy mode): fall back to the site default.
        return true;
    }
}

export default config;
