---
lastmod: 2026-12-11T00:00:00.000Z
title: Code Copy Button
description: One-click copy buttons on code blocks, with a clipboard fallback for insecure origins, Copied! and Copy failed feedback, and screen-reader announcements.
preview: /images/previews/code-copy-button.png
layout: default
categories:
    - docs
    - features
tags:
    - code
    - clipboard
    - developer-experience
    - ui
permalink: /docs/features/code-copy/
difficulty: beginner
estimated_reading_time: 5 minutes
sidebar:
    nav: docs
---

# Code Copy Button

Automatic copy buttons on all code blocks for easy clipboard copying.

![A highlighted JavaScript code block with a "Copy" button in its top-right corner, as rendered across the docs](/assets/images/docs/features/code-copy.png)

The button is injected automatically into every fenced code block — there's no front matter to set and nothing to import. Hover a block and click **Copy** to put its contents on the clipboard, with a brief "Copied!" confirmation.

## Overview

- **Automatic Injection**: Buttons added to all code blocks
- **Clipboard API**: Modern async clipboard access, with an `execCommand('copy')` fallback where `navigator.clipboard` is undefined (an insecure origin or an older browser)
- **Visual Feedback**: "Copied!" or "Copy failed" confirmation
- **Accessible**: Keyboard support, decorative icons hidden from assistive tech, and the outcome announced through a polite `role="status"` region

## Implementation

### JavaScript

A condensed view of `assets/js/code-copy.js` (the shipped file also adds the language header, line numbers and the `zer0:code-block-ready` event). `copyText()` is the helper under [Fallback for Older Browsers](#fallback-for-older-browsers), and `announceCopy()` writes to the status region under [Screen Reader Feedback](#screen-reader-feedback).

```javascript
var COPY_ICONS = { idle: 'bi-clipboard', copied: 'bi-check-circle', failed: 'bi-x-circle' };

// The icon is decorative; the visible text is the button's accessible name.
function setCopyState(button, label, state) {
  button.innerHTML =
    '<i class="bi ' + COPY_ICONS[state] + ' me-1" aria-hidden="true"></i>' + label;
  button.classList.toggle('copied', state === 'copied');
}

var button = document.createElement('button');
var idleLabel = 'Copy';
var revertTimer = null;
button.className = 'copy';
button.type = 'button';
button.setAttribute('title', 'Copy code to clipboard'); // a description, never an aria-label
setCopyState(button, idleLabel, 'idle');

function showOutcome(label, state, message) {
  setCopyState(button, label, state);
  announceCopy(message);
  clearTimeout(revertTimer);
  revertTimer = setTimeout(function () {
    setCopyState(button, idleLabel, 'idle');
  }, 2000);
}

button.addEventListener('click', function (e) {
  e.preventDefault();
  copyText(getCopyableCode(codeElement)).then(function () {
    showOutcome('Copied!', 'copied', 'Copied to clipboard');
  }).catch(function () {
    showOutcome('Copy failed', 'failed', 'Copy failed');
  });
});
```

## Styling

### Button Positioning

```css
pre.highlight {
  position: relative;
}

pre .copy {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  padding: 0.25rem 0.5rem;
  font-size: 0.75rem;
  background: var(--bs-secondary);
  color: white;
  border: none;
  border-radius: var(--bs-border-radius);
  opacity: 0;
  transition: opacity 0.2s;
}

pre:hover .copy {
  opacity: 1;
}

pre .copy:hover {
  background: var(--bs-primary);
}
```

### Success State

```css
pre .copy.copied {
  background: var(--bs-success);
}
```

## Customization

### Button Text

The idle label is `idleLabel`; the outcome labels and their announcements are the arguments to `showOutcome()`:

```javascript
var idleLabel = 'Copy';
showOutcome('Copied!', 'copied', 'Copied to clipboard');
showOutcome('Copy failed', 'failed', 'Copy failed');
```

### Icons

Icons live in `COPY_ICONS` and are rendered by `setCopyState()`. Whatever you use, keep it `aria-hidden="true"` so it never becomes part of the button's name:

```javascript
// Bootstrap Icons
button.innerHTML = '<i class="bi bi-clipboard" aria-hidden="true"></i>Copy';

// Text only
button.textContent = 'Copy';

// SVG icon
button.innerHTML = '<svg aria-hidden="true" focusable="false">...</svg>Copy';
```

### Always Visible

```css
pre .copy {
  opacity: 1;
}
```

### Different Position

```css
/* Bottom right */
pre .copy {
  top: auto;
  bottom: 0.5rem;
}

/* Top left */
pre .copy {
  right: auto;
  left: 0.5rem;
}
```

## Clipboard API

### Modern Approach

A minimal example of the async Clipboard API. It is not what the theme ships: on its own it throws where `navigator.clipboard` is undefined.

```javascript
navigator.clipboard.writeText(text)
  .then(() => console.log('Copied!'))
  .catch(err => console.error('Failed to copy:', err));
```

### Fallback for Older Browsers

`navigator.clipboard` is `undefined` on an insecure origin (any `http://` host other than `localhost`) and in older browsers, so calling `writeText` on it throws before any `.catch()` can run. The theme's `code-copy.js` uses it only when `navigator.clipboard && window.isSecureContext` holds, and otherwise falls back to `execCommand('copy')`, the same way `table-copy.js` does; if both fail the button reads **Copy failed**.

```javascript
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  // Fallback: a hidden, read-only textarea and execCommand('copy'),
  // whose false return (or a throw) is reported as a failure.
  return new Promise(function (resolve, reject) {
    try {
      var textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) resolve();
      else reject(new Error('Copy command failed'));
    } catch (err) {
      reject(err);
    }
  });
}
```

## Accessibility

### Name and Icons

The button's accessible name is its visible text — **Copy**, **Copied!** or **Copy failed** — so it never carries a static `aria-label` (one would hide the outcome from a screen reader). The `title` stays as its description and tooltip, and every icon is `aria-hidden="true"` in every state.

```html
<button type="button" class="copy" title="Copy code to clipboard">
  <i class="bi bi-clipboard me-1" aria-hidden="true"></i>Copy
</button>
```

### Focus Styles

```css
pre .copy:focus {
  outline: 2px solid var(--bs-primary);
  outline-offset: 2px;
}

pre .copy:focus-visible {
  opacity: 1;
}
```

### Screen Reader Feedback

A change to a focused button's `aria-label` is not reliably announced, so the outcome goes to one shared, visually hidden live region (WCAG 4.1.3 Status Messages), created on the first copy. It reads **Copied to clipboard** or **Copy failed**; the region is emptied and refilled 50 ms later, so the same message twice in a row is announced twice:

```html
<div class="visually-hidden" role="status" aria-live="polite" data-code-copy-status>
  Copied to clipboard
</div>
```

## Language-Specific

### Skip Certain Languages

```javascript
// Don't add to terminal output
if (pre.classList.contains('language-output')) return;
if (pre.classList.contains('language-console')) return;
```

### Custom Label by Language

Change the tooltip (`title`) or the visible idle label, never `aria-label`: an `aria-label` overrides the visible text, and a screen reader would no longer hear **Copied!** or **Copy failed**.

```javascript
var lang = pre.className.match(/language-(\w+)/);
if (lang) {
  button.setAttribute('title', `Copy ${lang[1]} code`);
}
```

## Troubleshooting

### Button Not Appearing

1. Check code block has `pre.highlight` or `pre code`
2. Verify JavaScript is loaded
3. Check CSS isn't hiding button
4. Inspect for duplicate buttons

### Copy Not Working

1. Check browser clipboard permissions
2. Verify HTTPS (required for the Clipboard API; over plain HTTP the `execCommand` fallback is used, and some browsers refuse it, which shows **Copy failed**)
3. Test in a secure context (`localhost` or HTTPS) to rule out the `execCommand` fallback
4. Check for JavaScript errors

### Styling Issues

1. Verify `position: relative` on pre
2. Check z-index conflicts
3. Test hover states
4. Verify button is inside pre

## Related

- [Code Highlighting](/docs/jekyll/code-highlighting/)
- [Mermaid Diagrams](/docs/features/mermaid-diagrams/)

## See also

- [[Features]]
- [[Code Highlighting]]
