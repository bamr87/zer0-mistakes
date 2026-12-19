// Feature: ZER0-030
//
// CONSUMER CONTRACT — code-block extension points (#412).
// ------------------------------------------------------
// `.code-block-header` is built HERE, at runtime, not emitted at build time, so
// a consumer adding a second action to code blocks has nothing in the markup to
// hook. Before this contract existed the only route was a `MutationObserver`
// over `#main-content` plus a guess at the wrapper's shape — and wrapper
// nesting is exactly what a theme refactor changes, so the guess was one
// release away from breaking. it-journey#634 got it wrong and silently rendered
// two buttons on every block (26 across 13) until it added a claim marker.
//
// Two ways in, both stable:
//
//   document.addEventListener('zer0:code-block-ready', function (e) {
//     e.detail; // { wrapper, header, pre, code, lang }
//   });
//
//   window.zer0OnCodeBlock(function (detail) { … });   // same shape, REPLAYED
//
// The event bubbles from the wrapper, fires exactly once per code block, and is
// dispatched after the block is fully decorated — line numbers, a11y attributes
// and the copy button are all in place before a consumer sees it. `header` is
// null for a standalone `<pre>` outside a Rouge wrapper, which has no header
// row; `lang` is null when the block declares no language.
//
// Because the sweep runs on `DOMContentLoaded`, a listener registered later
// would miss every block — so `window.__zer0CodeBlocks` holds the detail of
// every block already processed, and `zer0OnCodeBlock` replays that array
// before subscribing. Late registration is the NORMAL case for a deferred
// consumer script, not an edge case.
//
// Docs: docs/development/EXTENSION-POINTS.md
window.__zer0CodeBlocks = window.__zer0CodeBlocks || [];

window.zer0OnCodeBlock = function (listener) {
  if (typeof listener !== 'function') return function () {};
  window.__zer0CodeBlocks.forEach(function (detail) {
    listener(detail);
  });
  var handler = function (event) {
    listener(event.detail);
  };
  document.addEventListener('zer0:code-block-ready', handler);
  // Returned so a consumer can stop listening; harmless to ignore.
  return function () {
    document.removeEventListener('zer0:code-block-ready', handler);
  };
};

document.addEventListener('DOMContentLoaded', function () {
  var LANG_LABELS = {
    shell: 'bash',
    plaintext: 'text',
    console: 'console',
    'console-output': 'output'
  };

  function formatLang(lang) {
    return LANG_LABELS[lang] || lang;
  }

  function getLanguageLabel(element) {
    var rouge = element.closest('.highlighter-rouge');
    if (!rouge) return null;
    var match = rouge.className.match(/\blanguage-(\S+)/);
    return match ? formatLang(match[1]) : null;
  }

  function getCodeLineCount(codeElement) {
    var text = codeElement.textContent || '';
    if (text.length === 0) return 1;

    var lines = text.split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') {
      lines.pop();
    }

    return Math.max(lines.length, 1);
  }

  function countCodeLines(codeElement) {
    return codeElement.innerText
      .split('\n')
      .filter(function (line) { return line.trim().length > 0; })
      .length;
  }

  function getCopyableCode(codeElement) {
    return codeElement.innerText
      .split('\n')
      .filter(function (line) { return !line.trim().startsWith('#'); })
      .join('\n')
      .trim();
  }

  function getCodeBlockAnchor(wrapper) {
    return wrapper.querySelector('.code-block-body') || wrapper.querySelector('pre');
  }

  function ensureLineNumbers(preElement, codeElement) {
    if (preElement.closest('.code-block-body')) return;

    var lineCount = getCodeLineCount(codeElement);
    var numbers = [];
    for (var i = 1; i <= lineCount; i++) {
      numbers.push(String(i));
    }

    var body = document.createElement('div');
    body.className = 'code-block-body';
    body.classList.toggle('code-block-body--single-line', lineCount <= 1);

    var gutter = document.createElement('div');
    gutter.className = 'code-line-numbers';
    gutter.setAttribute('aria-hidden', 'true');
    gutter.textContent = numbers.join('\n');

    var parent = preElement.parentNode;
    parent.insertBefore(body, preElement);
    body.appendChild(gutter);
    body.appendChild(preElement);

    if (!preElement.closest('.highlighter-rouge')) {
      body.classList.add('code-block-body--standalone');
    }

    preElement.classList.add('has-line-numbers');
  }

  function ensureHeader(wrapper, lang) {
    var header = wrapper.querySelector('.code-block-header');
    if (header) return header;

    header = document.createElement('div');
    header.className = 'code-block-header';

    if (lang) {
      var label = document.createElement('span');
      label.className = 'code-block-lang';
      label.textContent = lang;
      header.appendChild(label);
    }

    wrapper.insertBefore(header, getCodeBlockAnchor(wrapper));
    return header;
  }

  // Copy with the async Clipboard API where it exists, else the legacy
  // execCommand('copy') path (#654). navigator.clipboard is undefined on an
  // insecure origin (http:// other than localhost) and in older browsers;
  // calling writeText on it threw synchronously, before .catch() could run.
  // Mirrors copyText() in table-copy.js.
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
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

  var COPY_ICONS = { idle: 'bi-clipboard', copied: 'bi-check-circle', failed: 'bi-x-circle' };

  // The icon is decorative (aria-hidden) in every state; the text beside it is
  // the button's accessible name, so it changes with the outcome.
  function setCopyState(button, label, state) {
    button.innerHTML =
      '<i class="bi ' + COPY_ICONS[state] + ' me-1" aria-hidden="true"></i>' + label;
    button.classList.toggle('copied', state === 'copied');
  }

  // One polite live region for every copy button on the page (WCAG 4.1.3):
  // a screen reader hears "Copied to clipboard" / "Copy failed" without focus
  // moving. Created on first use so a page without code blocks gets none.
  var copyStatus = null;
  function announceCopy(message) {
    if (!copyStatus) {
      copyStatus = document.createElement('div');
      copyStatus.className = 'visually-hidden';
      copyStatus.setAttribute('role', 'status');
      copyStatus.setAttribute('aria-live', 'polite');
      copyStatus.setAttribute('data-code-copy-status', '');
      document.body.appendChild(copyStatus);
    }
    // Clear first so the same message twice in a row is announced twice.
    copyStatus.textContent = '';
    setTimeout(function () { copyStatus.textContent = message; }, 50);
  }

  var preElements = new Set();
  document.querySelectorAll('pre.highlight, pre code').forEach(function (el) {
    var preElement = el.tagName === 'PRE' ? el : el.closest('pre');
    if (preElement) preElements.add(preElement);
  });

  // Every region needs a name of its own (axe landmark-unique, #593): two
  // blocks both called "bash code block" are one landmark listed twice in a
  // screen reader's region list, with nothing to tell them apart. So count the
  // names first, and number a name's blocks ("bash code block 2") only when
  // the page has more than one of it.
  function regionName(preElement) {
    return (getLanguageLabel(preElement) || 'Code') + ' code block';
  }
  function needsRegionName(preElement) {
    return !!preElement.querySelector('code') &&
      !preElement.hasAttribute('tabindex') &&
      !preElement.hasAttribute('aria-label');
  }
  var regionNameTotals = {};
  var regionNameSeen = {};
  preElements.forEach(function (preElement) {
    if (!needsRegionName(preElement)) return;
    var name = regionName(preElement);
    regionNameTotals[name] = (regionNameTotals[name] || 0) + 1;
  });

  preElements.forEach(function (preElement) {
    var codeElement = preElement.querySelector('code');
    if (!codeElement) return;

    var labelRegion = needsRegionName(preElement);

    ensureLineNumbers(preElement, codeElement);

    // a11y (WCAG 2.1.1 scrollable-region-focusable): a code block that can
    // scroll horizontally must be reachable by keyboard. Make every <pre> a
    // focusable region with a discernible name.
    if (!preElement.hasAttribute('tabindex')) {
      preElement.setAttribute('tabindex', '0');
      if (!preElement.hasAttribute('role')) preElement.setAttribute('role', 'region');
      if (labelRegion) {
        var name = regionName(preElement);
        if (regionNameTotals[name] > 1) {
          regionNameSeen[name] = (regionNameSeen[name] || 0) + 1;
          name += ' ' + regionNameSeen[name];
        }
        preElement.setAttribute('aria-label', name);
      }
    }

    if (preElement.querySelector('.copy')) return;

    var rougeWrapper = preElement.closest('.highlighter-rouge > .highlight');
    var lang = getLanguageLabel(preElement);
    var isSingleLine = countCodeLines(codeElement) <= 1;

    var button = document.createElement('button');
    var idleLabel = 'Copy';
    var revertTimer = null;
    button.className = 'copy';
    button.type = 'button';
    // No static aria-label: it would override the visible "Copied!" / "Copy
    // failed" text, hiding the outcome from assistive tech (#654). The title
    // stays as the accessible description and the hover tooltip.
    button.setAttribute('title', 'Copy code to clipboard');
    setCopyState(button, idleLabel, 'idle');
    button.tabIndex = 0;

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
      e.stopPropagation();

      copyText(getCopyableCode(codeElement)).then(function () {
        showOutcome('Copied!', 'copied', 'Copied to clipboard');
      }).catch(function (err) {
        console.error('Failed to copy:', err);
        showOutcome('Copy failed', 'failed', 'Copy failed');
      });
    });

    var wrapper;
    var header = null;
    if (rougeWrapper) {
      wrapper = rougeWrapper;
      header = ensureHeader(rougeWrapper, lang);
      header.appendChild(button);
      rougeWrapper.classList.toggle('code-block--single-line', isSingleLine);
      rougeWrapper.closest('.highlighter-rouge').classList.add('has-code-header');
    } else {
      // A standalone <pre> is its own wrapper and has no header row: the copy
      // button is positioned against the <pre> itself.
      wrapper = preElement;
      if (getComputedStyle(preElement).position === 'static') {
        preElement.style.position = 'relative';
      }
      preElement.appendChild(button);
      preElement.classList.toggle('code-block--single-line', isSingleLine);
    }

    preElement.classList.add('has-copy-button');

    // Published LAST, so a consumer never sees a half-decorated block. Exactly
    // once per block: `preElements` is a Set, and the `.copy` guard above makes
    // a second sweep over the same block a no-op. See the contract at the top.
    var detail = {
      wrapper: wrapper,
      header: header,
      pre: preElement,
      code: codeElement,
      lang: lang
    };
    window.__zer0CodeBlocks.push(detail);
    wrapper.dispatchEvent(new CustomEvent('zer0:code-block-ready', {
      bubbles: true,
      detail: detail
    }));
  });
});
