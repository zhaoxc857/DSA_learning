/* ==========================================================================
   js/code_editor.js — 零依赖离线 VS Code (Visual Studio Dark) 对齐编辑器引擎
   暴露全局接口：window.DSCodeEditor
   ========================================================================== */
(function (global) {
  'use strict';

  var VS_CONFIG = Object.freeze({
    theme: 'Visual Studio Dark',
    fontFamily: "Consolas, 'Courier New', monospace",
    fontSize: 18,
    lineHeight: 1.5,
    tabSize: 4,
    insertSpaces: true,
    unicodeHighlightNonBasicASCII: false
  });

  var INDENT = '    ';
  var OPEN_TO_CLOSE = {
    '(': ')',
    '[': ']',
    '{': '}',
    '"': '"',
    "'": "'"
  };
  var CLOSE_CHARS = new Set([')', ']', '}', '"', "'"]);
  var PAIR_STRINGS = new Set(['()', '[]', '{}', '""', "''"]);
  var MAX_UNDO_STACK = 200;

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function highlightText(text, lang) {
    if (global.DSRenderer && typeof global.DSRenderer.highlightCode === 'function') {
      return global.DSRenderer.highlightCode(text, lang || 'cpp');
    }
    return escapeHtml(text);
  }

  function countLines(text) {
    var count = 1;
    for (var i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) count++;
    }
    return count;
  }

  function getLineColFromOffset(text, offset) {
    var pos = Math.max(0, Math.min(text.length, offset || 0));
    var line = 1;
    var lastNl = -1;
    for (var i = 0; i < pos; i++) {
      if (text.charCodeAt(i) === 10) {
        line++;
        lastNl = i;
      }
    }
    var col = pos - lastNl;
    return {
      line: line,
      col: col,
      lines: countLines(text)
    };
  }

  function getOffsetFromLineCol(text, targetLine, targetCol) {
    var lines = String(text || '').split('\n');
    var lineIdx = Math.max(0, Math.min(lines.length - 1, (Number(targetLine) || 1) - 1));
    var colIdx = Math.max(0, Math.min(lines[lineIdx].length, (Number(targetCol) || 1) - 1));
    var offset = 0;
    for (var i = 0; i < lineIdx; i++) {
      offset += lines[i].length + 1;
    }
    return offset + colIdx;
  }

  function buildGutterHtml(totalLines, activeLine) {
    var parts = [];
    for (var i = 1; i <= totalLines; i++) {
      parts.push('<span class="vs-gutter-line' + (i === activeLine ? ' is-active' : '') + '">' + i + '</span>');
    }
    return parts.join('');
  }

  function renderMarkup(opts) {
    var o = opts || {};
    var lang = o.lang || 'cpp';
    var showGutter = o.showGutter !== false;
    var autoResize = !!o.autoResize;
    var value = o.value != null ? String(o.value) : '';
    var wrapClasses = ['vs-editor'];
    if (autoResize) wrapClasses.push('is-autoresize');
    if (o.wrapClass) wrapClasses.push(String(o.wrapClass));

    var taClasses = ['vs-editor-ta'];
    if (o.textareaClass) taClasses.push(String(o.textareaClass));

    var attrs = [];
    if (o.id) attrs.push('id="' + escapeHtml(o.id) + '"');
    attrs.push('class="' + escapeHtml(taClasses.join(' ')) + '"');
    if (o.placeholder) attrs.push('placeholder="' + escapeHtml(o.placeholder) + '"');
    if (o.ariaLabel) attrs.push('aria-label="' + escapeHtml(o.ariaLabel) + '"');
    if (o.textareaAttrs) attrs.push(String(o.textareaAttrs));
    attrs.push('spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" wrap="off"');

    var lines = countLines(value);
    var gutterHtml = showGutter
      ? '<div class="vs-editor-gutter" aria-hidden="true"><div class="vs-gutter-inner">' + buildGutterHtml(lines, 1) + '</div></div>'
      : '';

    var hlHtml = highlightText(value, lang);
    if (value.endsWith('\n')) {
      hlHtml += ' ';
    }

    return (
      '<div class="' + escapeHtml(wrapClasses.join(' ')) + '" data-vs-lang="' + escapeHtml(lang) + '">' +
        gutterHtml +
        '<div class="vs-editor-stage">' +
          '<div class="vs-active-line-bg" aria-hidden="true"></div>' +
          '<pre class="vs-editor-pre" aria-hidden="true"><code class="vs-editor-code">' + hlHtml + '</code></pre>' +
          '<textarea ' + attrs.join(' ') + '>' + escapeHtml(value) + '</textarea>' +
        '</div>' +
      '</div>'
    );
  }

  function countUnescapedQuotesBefore(str, quoteChar) {
    var count = 0;
    for (var i = 0; i < str.length; i++) {
      if (str[i] === '\\') {
        i++;
        continue;
      }
      if (str[i] === quoteChar) count++;
    }
    return count;
  }

  function isEscapedAt(str, idx) {
    var bs = 0;
    for (var i = idx - 1; i >= 0 && str.charAt(i) === '\\'; i--) {
      bs++;
    }
    return (bs % 2) === 1;
  }

  var CLOSE_TO_OPEN = {
    ')': '(',
    ']': '[',
    '}': '{'
  };

  function hasUnclosedOpenerBefore(str, pos, closeCh) {
    var openCh = CLOSE_TO_OPEN[closeCh];
    if (!openCh) return false;
    var depth = 0;
    var inQuote = null;
    var quoteDepth = 0;
    var inBlockComment = false;
    var blockDepth = 0;

    for (var i = 0; i < pos; i++) {
      var ch = str.charAt(i);
      var next = i + 1 < pos ? str.charAt(i + 1) : '';

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          blockDepth = 0;
          i++;
        } else if (ch === openCh) {
          blockDepth++;
        } else if (ch === closeCh && blockDepth > 0) {
          blockDepth--;
        }
        continue;
      }

      if (inQuote) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === inQuote) {
          inQuote = null;
          quoteDepth = 0;
        } else if (ch === openCh) {
          quoteDepth++;
        } else if (ch === closeCh && quoteDepth > 0) {
          quoteDepth--;
        }
        continue;
      }

      if (ch === '/' && next === '/') {
        var lineDepth = 0;
        i += 2;
        while (i < pos && str.charAt(i) !== '\n') {
          var c = str.charAt(i);
          if (c === openCh) lineDepth++;
          else if (c === closeCh && lineDepth > 0) lineDepth--;
          i++;
        }
        if (i >= pos && str.charAt(pos - 1) !== '\n') {
          return lineDepth > 0;
        }
        continue;
      }

      if (ch === '/' && next === '*') {
        inBlockComment = true;
        blockDepth = 0;
        i++;
        continue;
      }

      if (ch === '"' || ch === "'") {
        inQuote = ch;
        quoteDepth = 0;
        continue;
      }

      if (ch === openCh) {
        depth++;
      } else if (ch === closeCh && depth > 0) {
        depth--;
      }
    }

    if (inQuote) return quoteDepth > 0;
    if (inBlockComment) return blockDepth > 0;
    return depth > 0;
  }

  function attach(rootOrContainer, opts) {
    var o = opts || {};
    var rootEl = rootOrContainer && rootOrContainer.classList && rootOrContainer.classList.contains('vs-editor')
      ? rootOrContainer
      : (rootOrContainer ? rootOrContainer.querySelector('.vs-editor') : null);

    if (!rootEl) {
      throw new Error('DSCodeEditor.attach: .vs-editor root element not found');
    }

    var gutterEl = rootEl.querySelector('.vs-editor-gutter');
    var gutterInner = rootEl.querySelector('.vs-gutter-inner');
    var stageEl = rootEl.querySelector('.vs-editor-stage');
    var activeLineEl = rootEl.querySelector('.vs-active-line-bg');
    var preEl = rootEl.querySelector('.vs-editor-pre');
    var codeEl = rootEl.querySelector('.vs-editor-code');
    var ta = rootEl.querySelector('.vs-editor-ta');

    if (!stageEl || !preEl || !codeEl || !ta) {
      throw new Error('DSCodeEditor.attach: malformed .vs-editor DOM');
    }

    var curLang = o.lang || rootEl.getAttribute('data-vs-lang') || 'cpp';
    rootEl.setAttribute('data-vs-lang', curLang);
    var autoResize = o.autoResize !== undefined ? !!o.autoResize : rootEl.classList.contains('is-autoresize');
    if (autoResize) rootEl.classList.add('is-autoresize');
    var minHeight = typeof o.minHeight === 'number' ? o.minHeight : 92;

    if (o.value !== undefined && o.value !== null) {
      ta.value = String(o.value);
    }

    var isComposing = false;
    var destroyed = false;
    var lastAutoClosePos = -1;
    var lastLineCount = -1;
    var lastActiveLine = -1;
    var lastRenderedValue = null;
    var lastCursorSig = '';

    var undoStack = [{
      value: ta.value,
      selStart: ta.selectionStart || 0,
      selEnd: ta.selectionEnd || 0,
      ts: 0,
      coalesce: false
    }];
    var redoStack = [];

    function pushSnapshot(force, coalesceHint) {
      var val = ta.value;
      var s = ta.selectionStart || 0;
      var e = ta.selectionEnd || 0;
      var top = undoStack[undoStack.length - 1];
      if (top && top.value === val && top.selStart === s && top.selEnd === e) {
        return;
      }
      var now = Date.now();
      if (!force && coalesceHint && undoStack.length >= 2 && top && top.coalesce && (now - top.ts) < 500) {
        var lenDiff = val.length - top.value.length;
        if (Math.abs(lenDiff) === 1) {
          var changedChar = lenDiff > 0 ? val.charAt(Math.max(0, s - 1)) : top.value.charAt(s);
          if (changedChar !== '\n' && changedChar !== ' ' && changedChar !== '\t') {
            top.value = val;
            top.selStart = s;
            top.selEnd = e;
            top.ts = now;
            redoStack = [];
            return;
          }
        }
      }
      undoStack.push({
        value: val,
        selStart: s,
        selEnd: e,
        ts: now,
        coalesce: !force && !!coalesceHint
      });
      if (undoStack.length > MAX_UNDO_STACK) {
        undoStack.shift();
      }
      redoStack = [];
    }

    function getMetrics() {
      var cs = global.getComputedStyle(ta);
      var fontSize = parseFloat(cs.fontSize);
      if (isNaN(fontSize) || fontSize <= 0) fontSize = VS_CONFIG.fontSize;
      var lh = parseFloat(cs.lineHeight);
      if (isNaN(lh) || lh <= 0) lh = fontSize * VS_CONFIG.lineHeight;
      var padTop = parseFloat(cs.paddingTop);
      if (isNaN(padTop)) padTop = 14;
      return { lineHeight: lh, padTop: padTop };
    }

    function syncAutoResize() {
      if (!autoResize) return;
      var prevScrollTop = ta.scrollTop;
      ta.style.height = '0px';
      var contentH = ta.scrollHeight;
      var baseH = Math.max(minHeight, contentH);
      ta.style.height = baseH + 'px';
      var hBar = (ta.scrollWidth > ta.clientWidth) ? Math.max(0, ta.offsetHeight - ta.clientHeight) : 0;
      var nextH = Math.max(minHeight, contentH + hBar);
      var hStr = nextH + 'px';
      ta.style.height = hStr;
      rootEl.style.height = hStr;
      stageEl.style.height = hStr;
      if (gutterEl) gutterEl.style.height = hStr;
      ta.scrollTop = prevScrollTop;
    }

    function updateActiveLineAndCursor(forceCursorCb) {
      var val = ta.value;
      var selStart = ta.selectionStart || 0;
      var selEnd = ta.selectionEnd || 0;
      var info = getLineColFromOffset(val, selStart);
      var m = getMetrics();

      if (gutterInner) {
        if (info.lines !== lastLineCount) {
          gutterInner.innerHTML = buildGutterHtml(info.lines, info.line);
          lastLineCount = info.lines;
          lastActiveLine = info.line;
        } else if (info.line !== lastActiveLine) {
          if (lastActiveLine >= 1 && gutterInner.children[lastActiveLine - 1]) {
            gutterInner.children[lastActiveLine - 1].classList.remove('is-active');
          }
          if (gutterInner.children[info.line - 1]) {
            gutterInner.children[info.line - 1].classList.add('is-active');
          }
          lastActiveLine = info.line;
        }
      }

      if (activeLineEl) {
        var topPx = m.padTop + (info.line - 1) * m.lineHeight - ta.scrollTop;
        activeLineEl.style.top = topPx + 'px';
        activeLineEl.style.height = m.lineHeight + 'px';
      }

      var selLen = Math.abs(selEnd - selStart);
      var sig = info.line + ':' + info.col + ':' + info.lines + ':' + selLen;
      if ((forceCursorCb || sig !== lastCursorSig) && typeof o.onCursorChange === 'function') {
        lastCursorSig = sig;
        o.onCursorChange({
          line: info.line,
          col: info.col,
          lines: info.lines,
          selectionLength: selLen
        });
      }
    }

    function syncScroll() {
      preEl.scrollTop = ta.scrollTop;
      preEl.scrollLeft = ta.scrollLeft;
      if (gutterInner) {
        gutterInner.style.transform = 'translateY(' + (-ta.scrollTop) + 'px)';
      }
      updateActiveLineAndCursor(false);
    }

    function sync(forceCursorCb) {
      if (destroyed) return;
      var val = ta.value;
      if (val !== lastRenderedValue) {
        var hl = highlightText(val, curLang);
        if (val.endsWith('\n')) {
          hl += ' ';
        }
        codeEl.innerHTML = hl;
        lastRenderedValue = val;
      }
      syncAutoResize();
      syncScroll();
      if (forceCursorCb) {
        updateActiveLineAndCursor(true);
      }
    }

    function applyEdit(newVal, newSelStart, newSelEnd, notifyInput) {
      pushSnapshot(true, false);
      ta.value = newVal;
      ta.selectionStart = newSelStart;
      ta.selectionEnd = newSelEnd;
      lastAutoClosePos = -1;
      pushSnapshot(true, false);
      sync(true);
      if (notifyInput !== false && typeof o.onInput === 'function') {
        o.onInput(newVal);
      }
    }

    function undo() {
      if (undoStack.length <= 1) return false;
      var current = undoStack.pop();
      redoStack.push(current);
      var prev = undoStack[undoStack.length - 1];
      ta.value = prev.value;
      ta.selectionStart = prev.selStart;
      ta.selectionEnd = prev.selEnd;
      lastAutoClosePos = -1;
      sync(true);
      if (typeof o.onInput === 'function') {
        o.onInput(prev.value);
      }
      return true;
    }

    function redo() {
      if (!redoStack.length) return false;
      var next = redoStack.pop();
      undoStack.push(next);
      ta.value = next.value;
      ta.selectionStart = next.selStart;
      ta.selectionEnd = next.selEnd;
      lastAutoClosePos = -1;
      sync(true);
      if (typeof o.onInput === 'function') {
        o.onInput(next.value);
      }
      return true;
    }

    function getTouchedLineBounds(val, s, e) {
      var firstStart = s > 0 ? val.lastIndexOf('\n', s - 1) + 1 : 0;
      var effectiveEnd = (e > s && val.charAt(e - 1) === '\n') ? e - 1 : e;
      var nlAfter = val.indexOf('\n', effectiveEnd);
      var lastEnd = nlAfter === -1 ? val.length : nlAfter;
      return { firstStart: firstStart, lastEnd: lastEnd };
    }

    function handleTab(isShift) {
      var val = ta.value;
      var s = ta.selectionStart || 0;
      var e = ta.selectionEnd || 0;

      if (!isShift) {
        if (s === e) {
          applyEdit(val.slice(0, s) + INDENT + val.slice(e), s + 4, s + 4);
          return;
        }
        var selected = val.slice(s, e);
        var bounds = getTouchedLineBounds(val, s, e);
        var isFullSingleLine = (s === bounds.firstStart && (e === bounds.lastEnd || val.charAt(e - 1) === '\n'));
        if (selected.indexOf('\n') === -1 && !isFullSingleLine) {
          applyEdit(val.slice(0, s) + INDENT + val.slice(e), s + 4, s + 4);
          return;
        }
        var block = val.slice(bounds.firstStart, bounds.lastEnd);
        var lines = block.split('\n');
        var indented = lines.map(function (ln) { return INDENT + ln; }).join('\n');
        var newVal = val.slice(0, bounds.firstStart) + indented + val.slice(bounds.lastEnd);
        var newStart = s > bounds.firstStart ? s + 4 : bounds.firstStart;
        var newEnd = e + lines.length * 4;
        if (e > s && val.charAt(e - 1) === '\n') {
          // selection ended right after newline of last touched line
          newEnd = e + lines.length * 4;
        }
        applyEdit(newVal, newStart, newEnd);
        return;
      }

      // Shift+Tab outdent (1-4 spaces or 1 tab per touched line)
      var outBounds = getTouchedLineBounds(val, s, e);
      var outBlock = val.slice(outBounds.firstStart, outBounds.lastEnd);
      var outLines = outBlock.split('\n');
      var offsetCursor = outBounds.firstStart;
      var deltaStart = 0;
      var deltaEnd = 0;
      var totalRemoved = 0;
      var newLines = [];

      for (var i = 0; i < outLines.length; i++) {
        var ln = outLines[i];
        var m = ln.match(/^(?: {1,4}|\t)/);
        var rem = m ? m[0].length : 0;
        newLines.push(ln.slice(rem));
        if (s >= offsetCursor) {
          deltaStart += Math.min(rem, Math.max(0, s - offsetCursor));
        }
        if (e >= offsetCursor) {
          deltaEnd += Math.min(rem, Math.max(0, e - offsetCursor));
        }
        totalRemoved += rem;
        offsetCursor += ln.length + 1;
      }

      if (totalRemoved === 0) return;
      var replaced = newLines.join('\n');
      var nextVal = val.slice(0, outBounds.firstStart) + replaced + val.slice(outBounds.lastEnd);
      var nextStart = Math.max(outBounds.firstStart, s - deltaStart);
      var nextEnd = Math.max(nextStart, e - deltaEnd);
      applyEdit(nextVal, nextStart, nextEnd);
    }

    function handleEnter() {
      var val = ta.value;
      var s = ta.selectionStart || 0;
      var e = ta.selectionEnd || 0;
      var lineStart = s > 0 ? val.lastIndexOf('\n', s - 1) + 1 : 0;
      var beforeCaret = val.slice(lineStart, s);
      var indentMatch = beforeCaret.match(/^[ \t]*/);
      var baseIndent = indentMatch ? indentMatch[0] : '';
      var trimmedBefore = beforeCaret.replace(/[ \t]+$/, '');
      var afterCaret = val.slice(e);

      // {|} split indentation
      if (trimmedBefore.endsWith('{') && afterCaret.length > 0 && afterCaret.charAt(0) === '}') {
        var splitInsert = '\n' + baseIndent + INDENT + '\n' + baseIndent;
        var caretPos = s + 1 + baseIndent.length + INDENT.length;
        applyEdit(val.slice(0, s) + splitInsert + afterCaret, caretPos, caretPos);
        return;
      }

      var extra = '';
      if (
        trimmedBefore.endsWith('{') ||
        /^(?:case\b[^:]*|default|public|protected|private)\s*:$/.test(trimmedBefore.trim())
      ) {
        extra = INDENT;
      }
      var ins = '\n' + baseIndent + extra;
      var nextCaret = s + ins.length;
      applyEdit(val.slice(0, s) + ins + afterCaret, nextCaret, nextCaret);
    }

    function handleToggleComment() {
      var val = ta.value;
      var s = ta.selectionStart || 0;
      var e = ta.selectionEnd || 0;
      var bounds = getTouchedLineBounds(val, s, e);
      var block = val.slice(bounds.firstStart, bounds.lastEnd);
      var lines = block.split('\n');

      var nonEmpty = lines.filter(function (ln) { return ln.trim().length > 0; });
      var targetLines = nonEmpty.length ? nonEmpty : lines;
      var allCommented = targetLines.every(function (ln) { return /^[ \t]*\/\//.test(ln); });

      var offsetCursor = bounds.firstStart;
      var deltaStart = 0;
      var deltaEnd = 0;
      var outLines = [];

      if (allCommented) {
        for (var i = 0; i < lines.length; i++) {
          var ln = lines[i];
          var m = ln.match(/^([ \t]*)\/\/ ?/);
          var rem = 0;
          var nextLn = ln;
          if (m) {
            rem = m[0].length - m[1].length;
            nextLn = m[1] + ln.slice(m[0].length);
            var commentCol = offsetCursor + m[1].length;
            if (s > commentCol) deltaStart -= Math.min(rem, s - commentCol);
            if (e > commentCol) deltaEnd -= Math.min(rem, e - commentCol);
          }
          outLines.push(nextLn);
          offsetCursor += ln.length + 1;
        }
      } else {
        var minIndent = Infinity;
        for (var j = 0; j < lines.length; j++) {
          if (lines.length > 1 && lines[j].trim().length === 0) continue;
          var im = lines[j].match(/^[ \t]*/);
          var len = im ? im[0].length : 0;
          if (len < minIndent) minIndent = len;
        }
        if (!isFinite(minIndent)) minIndent = 0;

        for (var k = 0; k < lines.length; k++) {
          var curLn = lines[k];
          if (lines.length > 1 && curLn.trim().length === 0) {
            outLines.push(curLn);
          } else {
            var insAt = Math.min(minIndent, curLn.length);
            var nextCur = curLn.slice(0, insAt) + '// ' + curLn.slice(insAt);
            outLines.push(nextCur);
            var absIns = offsetCursor + insAt;
            if (s >= absIns) deltaStart += 3;
            if (e >= absIns) deltaEnd += 3;
          }
          offsetCursor += curLn.length + 1;
        }
      }

      var newBlock = outLines.join('\n');
      var newVal = val.slice(0, bounds.firstStart) + newBlock + val.slice(bounds.lastEnd);
      var newStart = Math.max(bounds.firstStart, s + deltaStart);
      var newEnd = Math.max(newStart, e + deltaEnd);
      applyEdit(newVal, newStart, newEnd);
    }

    function handleInput() {
      if (isComposing) return;
      lastAutoClosePos = -1;
      pushSnapshot(false, true);
      sync(true);
      if (typeof o.onInput === 'function') {
        o.onInput(ta.value);
      }
    }

    function handleKeyDown(ev) {
      if (ev.isComposing || ev.keyCode === 229 || isComposing) {
        return;
      }

      if (typeof o.onKeyDown === 'function') {
        var customHandled = o.onKeyDown(ev, ta, controller);
        if (customHandled === true || ev.defaultPrevented) {
          return;
        }
      }

      var mod = ev.ctrlKey || ev.metaKey;
      var keyLower = (ev.key || '').toLowerCase();

      if (mod && !ev.altKey && !ev.shiftKey && ev.key === 'Enter') {
        if (typeof o.onRunShortcut === 'function') {
          ev.preventDefault();
          o.onRunShortcut();
          return;
        }
      }

      if (mod && !ev.altKey && !ev.shiftKey && keyLower === 's') {
        if (typeof o.onSave === 'function') {
          ev.preventDefault();
          o.onSave(ta.value);
          return;
        }
      }

      if (mod && !ev.altKey && !ev.shiftKey && keyLower === 'z') {
        ev.preventDefault();
        undo();
        return;
      }

      if (mod && !ev.altKey && (keyLower === 'y' || (ev.shiftKey && keyLower === 'z'))) {
        ev.preventDefault();
        redo();
        return;
      }

      if (mod && !ev.altKey && (ev.key === '/' || ev.code === 'Slash')) {
        ev.preventDefault();
        handleToggleComment();
        return;
      }

      if (mod || ev.altKey) {
        return;
      }

      if (ev.key === 'Tab') {
        ev.preventDefault();
        handleTab(ev.shiftKey);
        return;
      }

      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        handleEnter();
        return;
      }

      var val = ta.value;
      var s = ta.selectionStart || 0;
      var e = ta.selectionEnd || 0;

      if (ev.key === 'Backspace' && !ev.shiftKey && s === e && s > 0) {
        var pair = val.charAt(s - 1) + val.charAt(s);
        if (PAIR_STRINGS.has(pair)) {
          ev.preventDefault();
          applyEdit(val.slice(0, s - 1) + val.slice(s + 1), s - 1, s - 1);
          return;
        }
      }

      // Overtype closing bracket/quote
      if (CLOSE_CHARS.has(ev.key) && s === e && val.charAt(s) === ev.key) {
        var isQuote = ev.key === '"' || ev.key === "'";
        var canOvertype = false;
        if (isQuote) {
          if (!isEscapedAt(val, s)) {
            if (lastAutoClosePos === s) {
              canOvertype = true;
            } else {
              var lineStart = s > 0 ? val.lastIndexOf('\n', s - 1) + 1 : 0;
              var lineBefore = val.slice(lineStart, s);
              if (countUnescapedQuotesBefore(lineBefore, ev.key) % 2 === 1) {
                canOvertype = true;
              }
            }
          }
        } else {
          canOvertype = (lastAutoClosePos === s) || hasUnclosedOpenerBefore(val, s, ev.key);
        }
        if (canOvertype) {
          ev.preventDefault();
          ta.selectionStart = ta.selectionEnd = s + 1;
          lastAutoClosePos = -1;
          updateActiveLineAndCursor(false);
          return;
        }
      }

      // Auto-closing pairs & selection wrapping
      if (Object.prototype.hasOwnProperty.call(OPEN_TO_CLOSE, ev.key)) {
        var openCh = ev.key;
        var closeCh = OPEN_TO_CLOSE[openCh];
        if (s !== e) {
          ev.preventDefault();
          var wrapped = openCh + val.slice(s, e) + closeCh;
          applyEdit(val.slice(0, s) + wrapped + val.slice(e), s + 1, e + 1);
          return;
        }

        var prevCh = s > 0 ? val.charAt(s - 1) : '';
        var nextCh = val.charAt(s);
        var isQuoteOpen = openCh === '"' || openCh === "'";

        if (isQuoteOpen) {
          var openLineStart = s > 0 ? val.lastIndexOf('\n', s - 1) + 1 : 0;
          var openLineBefore = val.slice(openLineStart, s);
          if (
            isEscapedAt(val, s) ||
            (countUnescapedQuotesBefore(openLineBefore, openCh) % 2 === 1) ||
            /[A-Za-z0-9_"']/.test(nextCh) ||
            (openCh === "'" && /[A-Za-z0-9_]/.test(prevCh))
          ) {
            return;
          }
        } else {
          if (/[A-Za-z0-9_]/.test(nextCh)) {
            return;
          }
        }

        ev.preventDefault();
        pushSnapshot(true, false);
        ta.value = val.slice(0, s) + openCh + closeCh + val.slice(e);
        ta.selectionStart = ta.selectionEnd = s + 1;
        lastAutoClosePos = s + 1;
        pushSnapshot(true, false);
        sync(true);
        if (typeof o.onInput === 'function') {
          o.onInput(ta.value);
        }
      }
    }

    function handleCursorUpdate() {
      if (isComposing) return;
      updateActiveLineAndCursor(false);
    }

    function handleCompositionStart() {
      isComposing = true;
    }

    function handleCompositionEnd() {
      isComposing = false;
      pushSnapshot(false, false);
      sync(true);
      if (typeof o.onInput === 'function') {
        o.onInput(ta.value);
      }
    }

    function handleGutterMouseDown(ev) {
      ev.preventDefault();
      ta.focus();
    }

    ta.addEventListener('input', handleInput);
    ta.addEventListener('keydown', handleKeyDown);
    ta.addEventListener('keyup', handleCursorUpdate);
    ta.addEventListener('mouseup', handleCursorUpdate);
    ta.addEventListener('click', handleCursorUpdate);
    ta.addEventListener('focus', handleCursorUpdate);
    ta.addEventListener('scroll', syncScroll);
    ta.addEventListener('compositionstart', handleCompositionStart);
    ta.addEventListener('compositionend', handleCompositionEnd);
    if (gutterEl) {
      gutterEl.addEventListener('mousedown', handleGutterMouseDown);
    }

    var resizeObserver = null;
    if (typeof global.ResizeObserver === 'function') {
      resizeObserver = new global.ResizeObserver(function () {
        if (!destroyed) sync(false);
      });
      resizeObserver.observe(rootEl);
    }

    var controller = {
      textarea: ta,
      root: rootEl,
      getValue: function () {
        return ta.value;
      },
      setValue: function (val, setOpts) {
        var next = String(val == null ? '' : val);
        var silent = setOpts && setOpts.silent;
        if (next !== ta.value) {
          ta.value = next;
          lastAutoClosePos = -1;
          pushSnapshot(true, false);
        }
        sync(true);
        if (!silent && typeof o.onInput === 'function') {
          o.onInput(ta.value);
        }
      },
      setLang: function (lang) {
        curLang = lang || 'cpp';
        rootEl.setAttribute('data-vs-lang', curLang);
        lastRenderedValue = null;
        sync(false);
      },
      getCursorPos: function () {
        var info = getLineColFromOffset(ta.value, ta.selectionStart || 0);
        info.selectionLength = Math.abs((ta.selectionEnd || 0) - (ta.selectionStart || 0));
        return info;
      },
      setCursorPos: function (line, col) {
        var offset = getOffsetFromLineCol(ta.value, line, col);
        ta.selectionStart = ta.selectionEnd = offset;
        lastAutoClosePos = -1;
        sync(true);
      },
      undo: undo,
      redo: redo,
      focus: function () {
        ta.focus();
      },
      sync: function () {
        lastRenderedValue = null;
        sync(true);
      },
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        ta.removeEventListener('input', handleInput);
        ta.removeEventListener('keydown', handleKeyDown);
        ta.removeEventListener('keyup', handleCursorUpdate);
        ta.removeEventListener('mouseup', handleCursorUpdate);
        ta.removeEventListener('click', handleCursorUpdate);
        ta.removeEventListener('focus', handleCursorUpdate);
        ta.removeEventListener('scroll', syncScroll);
        ta.removeEventListener('compositionstart', handleCompositionStart);
        ta.removeEventListener('compositionend', handleCompositionEnd);
        if (gutterEl) {
          gutterEl.removeEventListener('mousedown', handleGutterMouseDown);
        }
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
      }
    };

    sync(true);
    return controller;
  }

  function mount(containerEl, opts) {
    if (!containerEl) {
      throw new Error('DSCodeEditor.mount: containerEl is required');
    }
    containerEl.innerHTML = renderMarkup(opts);
    return attach(containerEl.querySelector('.vs-editor'), opts);
  }

  global.DSCodeEditor = {
    VS_CONFIG: VS_CONFIG,
    renderMarkup: renderMarkup,
    mount: mount,
    attach: attach
  };
})(window);
