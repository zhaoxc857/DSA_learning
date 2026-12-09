/* ==========================================================================
   js/notes_drawer.js — Notion 风格块级 Markdown 个人笔记工作台（屏幕中间下半部分）
   暴露全局接口：window.DSNotesDrawer
   ========================================================================== */
(function (global) {
  'use strict';

  var HEIGHT_KEY = 'ds_notes_drawer_h';

  var BLOCK_TYPES = [
    { type: 'paragraph', icon: '¶',  label: '正文段落',   desc: '普通文本段落',           shortcut: 'text',   keywords: 'p text para 正文 段落' },
    { type: 'h1',        icon: 'H1', label: '一级标题',   desc: '大号章节主标题',         shortcut: '# ',     keywords: 'h1 heading title 一级 标题' },
    { type: 'h2',        icon: 'H2', label: '二级标题',   desc: '中号小节标题',           shortcut: '## ',    keywords: 'h2 heading 二级 标题' },
    { type: 'h3',        icon: 'H3', label: '三级标题',   desc: '小号要点标题',           shortcut: '### ',   keywords: 'h3 heading 三级 标题' },
    { type: 'ul',        icon: '•',  label: '无序列表',   desc: '项目符号要点列表',       shortcut: '- ',     keywords: 'ul list bullet 列表 无序' },
    { type: 'ol',        icon: '1.', label: '有序列表',   desc: '自动编号步骤列表',       shortcut: '1. ',    keywords: 'ol number ordered 有序 编号 步骤' },
    { type: 'todo',      icon: '☑',  label: '待办清单',   desc: '可勾选的复习任务项',     shortcut: '[] ',    keywords: 'todo check task 待办 复选 清单' },
    { type: 'quote',     icon: '❝',  label: '引用摘录',   desc: '左侧竖线重点引用块',     shortcut: '> ',     keywords: 'quote 引用 摘录' },
    { type: 'callout',   icon: '💡', label: '高亮提示框', desc: '柔和底色易错点/口诀框',   shortcut: '! ',     keywords: 'callout note tip 提示 易错 口诀' },
    { type: 'code',      icon: '</>',label: 'C++ 代码块', desc: '深色等宽语法高亮代码',   shortcut: '```cpp', keywords: 'code cpp c++ 代码 源码' },
    { type: 'image',     icon: '🖼️', label: '图片',       desc: '粘贴截图 / 拖入 / 上传', shortcut: '/img',   keywords: 'img image pic photo picture 图片 插图 截图 照片' },
    { type: 'divider',   icon: '—',  label: '分割线',     desc: '精致水平内容分隔线',     shortcut: '---',    keywords: 'hr divider line 分割 线' }
  ];

  var idSeq = 1;
  function nextBlockId() {
    return 'nb_' + (idSeq++);
  }

  function normalizeImageWidth(w) {
    var n = Number(w);
    if (n === 50 || n === 75 || n === 100) return n;
    if (isFinite(n) && n >= 25 && n <= 100) {
      if (n <= 62) return 50;
      if (n <= 87) return 75;
      return 100;
    }
    return 100;
  }

  function makeBlock(type, text, extra) {
    var b = {
      id: nextBlockId(),
      type: type || 'paragraph',
      text: text != null ? String(text) : ''
    };
    if (type === 'todo') b.checked = Boolean(extra && extra.checked);
    if (type === 'code') b.lang = (extra && extra.lang) ? String(extra.lang) : 'cpp';
    if (type === 'image') {
      b.src = (extra && extra.src != null) ? String(extra.src) : '';
      b.caption = (extra && extra.caption != null) ? String(extra.caption) : (text != null ? String(text) : '');
      b.text = b.caption;
      b.widthPct = normalizeImageWidth(extra && extra.widthPct);
    }
    return b;
  }

  /* ------------------------------------------------------------------------
     Markdown <-> Notion Blocks 无损双向解析与序列化
     ------------------------------------------------------------------------ */
  function parseMarkdownToBlocks(md) {
    var raw = String(md || '').replace(/\r\n/g, '\n');
    if (!raw.trim()) return [makeBlock('paragraph', '')];

    var lines = raw.split('\n');
    var blocks = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      // 1. 围栏代码块 ```lang ... ```
      var fence = line.match(/^```([a-zA-Z0-9_+-]*)\s*$/);
      if (fence) {
        var lang = (fence[1] || 'cpp').trim() || 'cpp';
        var codeLines = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++; // skip closing ```
        blocks.push(makeBlock('code', codeLines.join('\n'), { lang: lang }));
        continue;
      }

      // 空行跳过（除非全空）
      if (!line.trim()) {
        i++;
        continue;
      }

      // 2. 分割线
      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
        blocks.push(makeBlock('divider', ''));
        i++;
        continue;
      }

      // 3. 标题 H1 / H2 / H3
      var hMatch = line.match(/^(#{1,3})\s+(.*)$/);
      if (hMatch) {
        blocks.push(makeBlock('h' + hMatch[1].length, hMatch[2]));
        i++;
        continue;
      }

      // 4. 待办清单 - [ ] / - [x]
      var todoMatch = line.match(/^\s*[-*+]\s+\[([ xX])\]\s?(.*)$/);
      if (todoMatch) {
        blocks.push(makeBlock('todo', todoMatch[2], { checked: todoMatch[1].toLowerCase() === 'x' }));
        i++;
        continue;
      }

      // 5. 无序列表 - / * / +
      var ulMatch = line.match(/^\s*[-*+]\s+(.*)$/);
      if (ulMatch) {
        blocks.push(makeBlock('ul', ulMatch[1]));
        i++;
        continue;
      }

      // 6. 有序列表 1.
      var olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
      if (olMatch) {
        blocks.push(makeBlock('ol', olMatch[1]));
        i++;
        continue;
      }

      // 7. Callout (> [!NOTE] ...) 或 Quote (> ...)
      var calloutMatch = line.match(/^>\s*\[!(?:NOTE|TIP|IMPORTANT|WARNING)\]\s*(.*)$/i);
      if (calloutMatch) {
        var cText = calloutMatch[1] || '';
        // 兼容两行写法的 > [!NOTE]\n> 内容
        if (!cText && i + 1 < lines.length && /^>\s?/.test(lines[i + 1])) {
          i++;
          cText = lines[i].replace(/^>\s?/, '');
        }
        blocks.push(makeBlock('callout', cText));
        i++;
        continue;
      }
      var quoteMatch = line.match(/^>\s?(.*)$/);
      if (quoteMatch) {
        blocks.push(makeBlock('quote', quoteMatch[1]));
        i++;
        continue;
      }

      // 8. 图片块 ![caption](src) / ![caption](src "w=75") / ![caption|w=75](src)
      var imgMatch = line.match(/^\s*!\[((?:\\.|[^\]])*)\]\((?:<([^>]+)>|([^)\s]+))(?:\s+"([^"]*)")?\)\s*$/);
      if (imgMatch) {
        var rawCap = (imgMatch[1] || '').replace(/\\([\[\]\\])/g, '$1');
        var imgSrc = (imgMatch[2] || imgMatch[3] || '').trim();
        var imgTitle = (imgMatch[4] || '').trim();
        var wPct = 100;
        var titleW = imgTitle.match(/^w=(\d+)$/i);
        if (titleW) {
          wPct = normalizeImageWidth(titleW[1]);
        } else {
          var capW = rawCap.match(/^(.*?)\|w=(\d+)$/i);
          if (capW) {
            rawCap = capW[1];
            wPct = normalizeImageWidth(capW[2]);
          }
        }
        blocks.push(makeBlock('image', rawCap, { src: imgSrc, caption: rawCap, widthPct: wPct }));
        i++;
        continue;
      }

      // 9. 普通段落
      blocks.push(makeBlock('paragraph', line));
      i++;
    }

    return blocks.length ? blocks : [makeBlock('paragraph', '')];
  }

  function escapeImageCaptionForMd(caption) {
    return String(caption == null ? '' : caption)
      .replace(/\r?\n/g, ' ')
      .replace(/([\]\\])/g, '\\$1');
  }

  function serializeBlocksToMarkdown(blocks) {
    if (!Array.isArray(blocks) || !blocks.length) return '';
    var out = [];
    var olCounter = 0;

    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.type === 'ol') {
        olCounter++;
      } else {
        olCounter = 0;
      }

      if (b.type === 'h1') out.push('# ' + b.text);
      else if (b.type === 'h2') out.push('## ' + b.text);
      else if (b.type === 'h3') out.push('### ' + b.text);
      else if (b.type === 'ul') out.push('- ' + b.text);
      else if (b.type === 'ol') out.push(olCounter + '. ' + b.text);
      else if (b.type === 'todo') out.push('- [' + (b.checked ? 'x' : ' ') + '] ' + b.text);
      else if (b.type === 'quote') out.push('> ' + b.text);
      else if (b.type === 'callout') out.push('> [!NOTE] ' + b.text);
      else if (b.type === 'code') out.push('```' + (b.lang || 'cpp') + '\n' + b.text + '\n```');
      else if (b.type === 'image') {
        var imgSrc = String(b.src || '').trim();
        if (imgSrc) {
          var cap = escapeImageCaptionForMd(b.caption != null ? b.caption : b.text);
          var w = normalizeImageWidth(b.widthPct);
          var wrappedSrc = /\s/.test(imgSrc) ? '<' + imgSrc + '>' : imgSrc;
          var wSuffix = (w !== 100) ? ' "w=' + w + '"' : '';
          out.push('![' + cap + '](' + wrappedSrc + wSuffix + ')');
        }
      }
      else if (b.type === 'divider') out.push('---');
      else out.push(b.text);
    }

    var joined = out.join('\n').replace(/^\n+|\n+$/g, '');
    return joined;
  }

  /* ------------------------------------------------------------------------
     状态管理
     ------------------------------------------------------------------------ */
  var state = {
    open: false,
    expanded: false,
    chapterId: '00',
    editorMode: 'blocks', // 'blocks' | 'source'
    blocks: [makeBlock('paragraph', '')],
    focusedBlockId: null,
    lastFocusedBlockId: null,
    savedHeightPx: (typeof localStorage !== 'undefined' ? Number(localStorage.getItem(HEIGHT_KEY) || 0) : 0) || 0,
    slash: { open: false, blockId: null, query: '', activeIdx: 0, insertBelow: false },
    blockMenu: { open: false, blockId: null },
    lightbox: { open: false, src: '', resolvedUrl: '', caption: '', blockId: null },
    pendingImageTarget: null,
    dragBlockId: null,
    dragFileDepth: 0,
    listeners: []
  };

  var rootEl = null;
  var fabGroupEl = null;
  var lightboxEl = null;
  var fileInputEl = null;
  var saveTimer = null;
  var initialized = false;
  var activeCodeEditor = null;

  function destroyActiveCodeEditor() {
    if (activeCodeEditor && typeof activeCodeEditor.destroy === 'function') {
      try { activeCodeEditor.destroy(); } catch (e) {}
    }
    activeCodeEditor = null;
  }

  function scheduleBlockBlur(bid) {
    setTimeout(function () {
      if (!rootEl) return;
      var active = document.activeElement;
      if (active && active.closest && active.closest('#dn-slash-menu')) return;
      if (active && active.closest && active.closest('[data-blk-id="' + bid + '"]')) return;
      if (active && active.getAttribute && active.getAttribute('data-blk-input') === bid) return;
      if (state.focusedBlockId === bid) {
        state.focusedBlockId = null;
        closeSlashMenu();
        renderCanvas();
      }
    }, 120);
  }

  function handleSourceTab(ta, isShift) {
    var val = ta.value;
    var s = ta.selectionStart || 0;
    var e = ta.selectionEnd || 0;
    var INDENT = '    ';
    var firstStart = s > 0 ? val.lastIndexOf('\n', s - 1) + 1 : 0;
    var effectiveEnd = (e > s && val.charAt(e - 1) === '\n') ? e - 1 : e;
    var nlAfter = val.indexOf('\n', effectiveEnd);
    var lastEnd = nlAfter === -1 ? val.length : nlAfter;

    if (!isShift) {
      if (s === e) {
        ta.value = val.slice(0, s) + INDENT + val.slice(e);
        ta.selectionStart = ta.selectionEnd = s + 4;
        return true;
      }
      var selected = val.slice(s, e);
      var isFullSingleLine = (s === firstStart && (e === lastEnd || val.charAt(e - 1) === '\n'));
      if (selected.indexOf('\n') === -1 && !isFullSingleLine) {
        ta.value = val.slice(0, s) + INDENT + val.slice(e);
        ta.selectionStart = ta.selectionEnd = s + 4;
        return true;
      }
      var block = val.slice(firstStart, lastEnd);
      var lines = block.split('\n');
      var indented = lines.map(function (ln) { return INDENT + ln; }).join('\n');
      ta.value = val.slice(0, firstStart) + indented + val.slice(lastEnd);
      ta.selectionStart = s > firstStart ? s + 4 : firstStart;
      ta.selectionEnd = e + lines.length * 4;
      return true;
    }

    var outBlock = val.slice(firstStart, lastEnd);
    var outLines = outBlock.split('\n');
    var offsetCursor = firstStart;
    var deltaStart = 0;
    var deltaEnd = 0;
    var totalRemoved = 0;
    var newLines = [];
    for (var i = 0; i < outLines.length; i++) {
      var ln = outLines[i];
      var m = ln.match(/^(?: {1,4}|\t)/);
      var rem = m ? m[0].length : 0;
      newLines.push(ln.slice(rem));
      if (s >= offsetCursor) deltaStart += Math.min(rem, Math.max(0, s - offsetCursor));
      if (e >= offsetCursor) deltaEnd += Math.min(rem, Math.max(0, e - offsetCursor));
      totalRemoved += rem;
      offsetCursor += ln.length + 1;
    }
    if (totalRemoved === 0) return false;
    ta.value = val.slice(0, firstStart) + newLines.join('\n') + val.slice(lastEnd);
    var nextStart = Math.max(firstStart, s - deltaStart);
    var nextEnd = Math.max(nextStart, e - deltaEnd);
    ta.selectionStart = nextStart;
    ta.selectionEnd = nextEnd;
    return true;
  }

  function escapeHtml(s) {
    return global.DSRenderer ? global.DSRenderer.escapeHtml(s) : String(s || '');
  }

  function renderInlineFormatted(text) {
    var s = String(text || '');
    if (!s) return '';
    // 行内代码、数学公式、加粗、斜体、删除线
    var stash = [];
    function put(html) {
      var idx = stash.length;
      stash.push(html);
      return '\x01N' + idx + '\x01';
    }
    s = s.replace(/`([^`\n]+)`/g, function (_, c) {
      return put('<code class="dn-inline-code">' + escapeHtml(c) + '</code>');
    });
    if (global.DSRenderer && typeof global.DSRenderer.renderMath === 'function') {
      s = s.replace(/\$([^$\n]+?)\$/g, function (_, expr) {
        return put(global.DSRenderer.renderMath(expr, false));
      });
    }
    s = escapeHtml(s);
    s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, '$1<em>$2</em>');
    s = s.replace(/\x01N(\d+)\x01/g, function (_, idx) { return stash[Number(idx)] || ''; });
    return s;
  }

  function notify(msg, type) {
    if (global.DSGamify && typeof global.DSGamify.toast === 'function') {
      global.DSGamify.toast(msg, type);
    } else if (global.DSApp && typeof global.DSApp.toast === 'function') {
      global.DSApp.toast(msg, type);
    }
  }

  function getChapters() {
    if (global.DS_MANIFEST && Array.isArray(global.DS_MANIFEST.chapters) && global.DS_MANIFEST.chapters.length) {
      return global.DS_MANIFEST.chapters;
    }
    return [
      { id: '00', title: '第 0 章 C与C++基础回顾', shortTitle: '00 C/C++基础' },
      { id: '01', title: '第 1 章 绪论', shortTitle: '01 绪论' },
      { id: '02', title: '第 2 章 线性表', shortTitle: '02 线性表' },
      { id: '03', title: '第 3 章 线性表的扩展', shortTitle: '03 栈队串' },
      { id: '04', title: '第 4 章 树', shortTitle: '04 树' },
      { id: '05', title: '第 5 章 图', shortTitle: '05 图' },
      { id: '06', title: '第 6 章 查找', shortTitle: '06 查找' },
      { id: '07', title: '第 7 章 排序', shortTitle: '07 排序' }
    ];
  }

  function getNote(chapId) {
    if (global.DSGamify && typeof global.DSGamify.getNote === 'function') {
      return global.DSGamify.getNote(chapId) || '';
    }
    return '';
  }

  function persistCurrentMarkdown(mdText) {
    if (global.DSGamify && typeof global.DSGamify.saveNote === 'function') {
      global.DSGamify.saveNote(state.chapterId, mdText);
    }
    emitChange(state.chapterId, mdText);
    updateStatsDisplay(mdText);

    var saveStatus = rootEl ? rootEl.querySelector('#dn-save-status') : null;
    if (saveStatus) saveStatus.textContent = '保存中…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (saveStatus) saveStatus.textContent = '✓ 已自动保存';
      refreshChapterSelectorDots();
    }, 240);
  }

  function persistFromBlocks() {
    var md = serializeBlocksToMarkdown(state.blocks);
    persistCurrentMarkdown(md);
    return md;
  }

  function emitChange(chapId, text) {
    for (var i = 0; i < state.listeners.length; i++) {
      try { state.listeners[i](chapId, text); } catch (e) {}
    }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    state.listeners.push(fn);
    return function () {
      var idx = state.listeners.indexOf(fn);
      if (idx !== -1) state.listeners.splice(idx, 1);
    };
  }

  function getChapterTitle(chapId) {
    var list = getChapters();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === chapId) return list[i].title || list[i].shortTitle || chapId;
    }
    return chapId;
  }

  function downloadMd(filename, content) {
    var blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function clampHeight(px) {
    var vh = window.innerHeight || 900;
    var minH = Math.min(340, Math.round(vh * 0.42));
    var maxH = Math.round(vh * 0.80);
    return Math.max(minH, Math.min(maxH, Math.round(px)));
  }

  function applyDrawerHeight() {
    if (!rootEl) return;
    if (state.expanded) {
      rootEl.style.height = '76vh';
    } else if (state.savedHeightPx >= 340) {
      rootEl.style.height = clampHeight(state.savedHeightPx) + 'px';
    } else {
      rootEl.style.height = '48vh';
    }
  }

  function getBookmarksCount() {
    if (global.DSGamify) {
      if (typeof global.DSGamify.getBookmarks === 'function') {
        return (global.DSGamify.getBookmarks() || []).length;
      }
      if (typeof global.DSGamify.getState === 'function') {
        return ((global.DSGamify.getState() || {}).bookmarks || []).length;
      }
    }
    return 0;
  }

  function updateFabGroup() {
    if (!fabGroupEl) return;
    fabGroupEl.classList.toggle('hidden', state.open);
    var bmCountEl = fabGroupEl.querySelector('#ds-fab-bm-count');
    if (bmCountEl) bmCountEl.textContent = String(getBookmarksCount());
    var curText = getNote(state.chapterId).trim();
    var dot = fabGroupEl.querySelector('.dn-fab-dot');
    if (dot) dot.classList.toggle('hidden', !curText);
  }

  function buildChapterOptionsHtml() {
    return getChapters().map(function (c) {
      var hasNote = !!getNote(c.id).trim();
      return (
        '<option value="' + escapeHtml(c.id) + '"' + (c.id === state.chapterId ? ' selected' : '') + '>' +
          (hasNote ? '● ' : '○ ') + escapeHtml(c.shortTitle || c.title) +
        '</option>'
      );
    }).join('');
  }

  function refreshChapterSelectorDots() {
    if (!rootEl) return;
    var sel = rootEl.querySelector('#dn-chapter-select');
    if (!sel) return;
    sel.innerHTML = buildChapterOptionsHtml();
    sel.value = state.chapterId;
  }

  function updateStatsDisplay(mdText) {
    if (!rootEl) return;
    var statsEl = rootEl.querySelector('#dn-stats');
    if (!statsEl) return;
    var txt = mdText != null ? mdText : serializeBlocksToMarkdown(state.blocks);
    var blockCount = state.blocks.length;
    var imgCount = 0;
    for (var i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].type === 'image') imgCount++;
    }
    statsEl.textContent = blockCount + ' 块' + (imgCount ? ' · ' + imgCount + ' 图' : '') + ' · ' + txt.length + ' 字';
  }

  function autoResizeTextarea(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.max(24, ta.scrollHeight) + 'px';
  }

  /* ------------------------------------------------------------------------
     图片存储清理、尺寸调节、下载、灯箱预览与 4 种插图管道
     ------------------------------------------------------------------------ */
  function maybeDeleteOrphanImage(src) {
    if (!src || !global.DSNoteImages || typeof global.DSNoteImages.extractId !== 'function') return;
    if (typeof global.DSNoteImages.isNoteImageRef === 'function' && !global.DSNoteImages.isNoteImageRef(src)) return;
    var imgId = global.DSNoteImages.extractId(src);
    if (!imgId) return;
    for (var i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].type === 'image' && state.blocks[i].src === src) return;
    }
    var chapters = getChapters();
    for (var c = 0; c < chapters.length; c++) {
      if (chapters[c].id === state.chapterId) continue;
      var noteTxt = getNote(chapters[c].id);
      if (noteTxt && noteTxt.indexOf(src) !== -1) return;
    }
    if (typeof global.DSNoteImages.deleteImage === 'function') {
      global.DSNoteImages.deleteImage(imgId).catch(function () {});
    }
  }

  function setImageBlockWidth(bid, widthPct) {
    var idx = findBlockIndex(bid);
    if (idx === -1 || state.blocks[idx].type !== 'image') return;
    var w = normalizeImageWidth(widthPct);
    state.blocks[idx].widthPct = w;
    persistFromBlocks();
    if (!rootEl) return;
    var fig = rootEl.querySelector('[data-img-blk="' + bid + '"]');
    if (fig) {
      var frame = fig.querySelector('.dn-img-frame');
      if (frame) frame.style.width = w + '%';
      fig.querySelectorAll('[data-img-width]').forEach(function (btn) {
        btn.classList.toggle('active', Number(btn.getAttribute('data-img-width')) === w);
      });
    } else {
      renderCanvas();
    }
  }

  function guessExtFromDataUrl(url) {
    var m = String(url || '').match(/^data:image\/([a-zA-Z0-9+.-]+);/i);
    if (!m) return 'png';
    var sub = m[1].toLowerCase();
    if (sub === 'jpeg') return 'jpg';
    if (sub === 'svg+xml') return 'svg';
    return sub;
  }

  function triggerImageDownload(url, caption) {
    if (!url) {
      notify('图片尚未加载完成，暂无法下载', 'warn');
      return;
    }
    var ext = guessExtFromDataUrl(url);
    var safeBase = String(caption || ('笔记图片_' + state.chapterId))
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .trim()
      .slice(0, 48) || ('笔记图片_' + state.chapterId);
    var a = document.createElement('a');
    a.href = url;
    a.download = safeBase + '.' + ext;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    notify('已下载图片：' + safeBase + '.' + ext, 'success');
  }

  function downloadImageBlock(bid) {
    var idx = findBlockIndex(bid);
    if (idx === -1 || state.blocks[idx].type !== 'image') return;
    var blk = state.blocks[idx];
    var resolver = (global.DSNoteImages && typeof global.DSNoteImages.resolveUrl === 'function')
      ? global.DSNoteImages.resolveUrl(blk.src)
      : Promise.resolve(blk.src);
    resolver.then(function (url) {
      triggerImageDownload(url, blk.caption);
    }).catch(function () {
      notify('下载图片失败，请重试', 'error');
    });
  }

  function openLightbox(bid) {
    var idx = findBlockIndex(bid);
    if (idx === -1 || state.blocks[idx].type !== 'image') return;
    ensureDom();
    if (!lightboxEl) return;

    var blk = state.blocks[idx];
    var cached = (global.DSNoteImages && typeof global.DSNoteImages.getCachedUrl === 'function')
      ? global.DSNoteImages.getCachedUrl(blk.src)
      : blk.src;

    state.lightbox = {
      open: true,
      src: blk.src,
      resolvedUrl: cached || '',
      caption: blk.caption || '',
      blockId: bid
    };

    var imgEl = lightboxEl.querySelector('#dn-lightbox-img');
    var titleEl = lightboxEl.querySelector('#dn-lightbox-title');
    var dimsEl = lightboxEl.querySelector('#dn-lightbox-dims');
    var capEl = lightboxEl.querySelector('#dn-lightbox-caption');

    if (titleEl) titleEl.textContent = blk.caption ? ('🖼️ ' + blk.caption) : '🖼️ 笔记图片高清预览';
    if (dimsEl) dimsEl.textContent = '';
    if (capEl) {
      if (blk.caption) {
        capEl.textContent = blk.caption;
        capEl.classList.remove('hidden');
      } else {
        capEl.textContent = '';
        capEl.classList.add('hidden');
      }
    }

    function applyLightboxSrc(url) {
      if (!state.lightbox.open || state.lightbox.blockId !== bid) return;
      state.lightbox.resolvedUrl = url || '';
      if (!imgEl) return;
      if (!url) {
        imgEl.removeAttribute('src');
        if (dimsEl) dimsEl.textContent = '图片加载失败';
        return;
      }
      imgEl.onload = function () {
        if (dimsEl && imgEl.naturalWidth > 0) {
          dimsEl.textContent = imgEl.naturalWidth + ' × ' + imgEl.naturalHeight;
        }
      };
      imgEl.src = url;
      if (imgEl.complete && imgEl.naturalWidth > 0 && dimsEl) {
        dimsEl.textContent = imgEl.naturalWidth + ' × ' + imgEl.naturalHeight;
      }
    }

    lightboxEl.classList.remove('hidden');

    if (cached) {
      applyLightboxSrc(cached);
    } else if (global.DSNoteImages && typeof global.DSNoteImages.resolveUrl === 'function') {
      global.DSNoteImages.resolveUrl(blk.src).then(applyLightboxSrc).catch(function () {
        applyLightboxSrc('');
      });
    } else {
      applyLightboxSrc(blk.src);
    }
  }

  function closeLightbox() {
    if (!state.lightbox.open) return;
    state.lightbox.open = false;
    state.lightbox.blockId = null;
    if (lightboxEl) {
      lightboxEl.classList.add('hidden');
      var imgEl = lightboxEl.querySelector('#dn-lightbox-img');
      if (imgEl) imgEl.removeAttribute('src');
    }
  }

  function deriveImageCaption(file, source) {
    var rawName = (file && typeof file.name === 'string') ? file.name.trim() : '';
    var stem = rawName.replace(/\.[^.]+$/, '').replace(/[\[\]()\r\n]+/g, ' ').trim();
    var isGeneric = !stem || /^(image|clipboard|screenshot|blob|pasted?|unnamed|capture)$/i.test(stem);
    if (source === 'paste') {
      return isGeneric ? '粘贴截图' : stem;
    }
    return isGeneric ? '笔记图片' : stem;
  }

  function captureCurrentInsertTarget(explicitTarget) {
    if (explicitTarget) return explicitTarget;
    if (state.editorMode === 'source') {
      var srcTa = rootEl ? rootEl.querySelector('#dn-source-textarea') : null;
      return {
        mode: 'source',
        selStart: srcTa ? srcTa.selectionStart : null,
        selEnd: srcTa ? srcTa.selectionEnd : null
      };
    }
    return {
      mode: 'blocks',
      blockId: state.focusedBlockId || state.lastFocusedBlockId,
      replaceIfEmpty: true
    };
  }

  function openImageFilePicker(targetOpts) {
    ensureDom();
    if (!fileInputEl) return;
    state.pendingImageTarget = captureCurrentInsertTarget(targetOpts);
    fileInputEl.value = '';
    fileInputEl.click();
  }

  function insertImageFiles(files, options) {
    options = options || {};
    if (!global.DSNoteImages || typeof global.DSNoteImages.saveFile !== 'function') {
      notify('图片引擎尚未加载，请刷新页面后重试', 'error');
      return Promise.resolve([]);
    }

    var validFiles = [];
    for (var i = 0; i < (files ? files.length : 0); i++) {
      if (global.DSNoteImages.isImageFile(files[i])) validFiles.push(files[i]);
    }
    if (!validFiles.length) {
      notify('未检测到有效的图片文件（支持 PNG / JPG / WebP / GIF）', 'warn');
      return Promise.resolve([]);
    }

    var saveStatus = rootEl ? rootEl.querySelector('#dn-save-status') : null;
    if (saveStatus) saveStatus.textContent = '🖼️ 正在处理图片…';
    notify(validFiles.length > 1 ? ('正在处理 ' + validFiles.length + ' 张图片…') : '正在处理图片…', 'info');

    var source = options.source || 'paste';
    var targetMode = options.mode || state.editorMode;
    var results = [];
    var errors = [];
    var chain = Promise.resolve();

    validFiles.forEach(function (file) {
      chain = chain.then(function () {
        return global.DSNoteImages.saveFile(file).then(function (saved) {
          results.push({
            saved: saved,
            caption: deriveImageCaption(file, source)
          });
        }).catch(function (err) {
          errors.push(err);
        });
      });
    });

    return chain.then(function () {
      if (!results.length) {
        if (saveStatus) saveStatus.textContent = '✓ 已同步';
        notify((errors[0] && errors[0].message) ? errors[0].message : '图片处理失败，请重试', 'error');
        return [];
      }

      var totalBytes = 0;
      var usedFallback = false;
      for (var r = 0; r < results.length; r++) {
        totalBytes += results[r].saved.sizeBytes || 0;
        if (results[r].saved.storage === 'inline-fallback') usedFallback = true;
      }

      if (targetMode === 'source' && state.editorMode === 'source') {
        var srcTa = rootEl ? rootEl.querySelector('#dn-source-textarea') : null;
        var mdLines = results.map(function (item) {
          return '![' + escapeImageCaptionForMd(item.caption) + '](' + item.saved.refUrl + ')';
        });
        if (srcTa) {
          var val = srcTa.value;
          var s = (typeof options.selStart === 'number') ? Math.max(0, Math.min(val.length, options.selStart)) : (typeof srcTa.selectionStart === 'number' ? srcTa.selectionStart : val.length);
          var e = (typeof options.selEnd === 'number') ? Math.max(s, Math.min(val.length, options.selEnd)) : (typeof srcTa.selectionEnd === 'number' ? srcTa.selectionEnd : s);
          var before = val.slice(0, s);
          var after = val.slice(e);
          var prefixNl = (before.length > 0 && !before.endsWith('\n')) ? '\n' : '';
          var suffixNl = (after.length > 0 && !after.startsWith('\n')) ? '\n' : '';
          var inserted = prefixNl + mdLines.join('\n') + suffixNl;
          srcTa.value = before + inserted + after;
          var newPos = before.length + inserted.length;
          srcTa.focus();
          try { srcTa.setSelectionRange(newPos, newPos); } catch (err) {}
          state.blocks = parseMarkdownToBlocks(srcTa.value);
          persistCurrentMarkdown(srcTa.value);
        } else {
          var extraBlocks = results.map(function (item) {
            return makeBlock('image', item.caption, { src: item.saved.refUrl, caption: item.caption, widthPct: 100 });
          });
          state.blocks = state.blocks.concat(extraBlocks);
          persistFromBlocks();
          renderCanvas();
        }
      } else {
        var anchorId = options.blockId || state.focusedBlockId || state.lastFocusedBlockId;
        var idx = findBlockIndex(anchorId);
        var newBlocks = results.map(function (item) {
          return makeBlock('image', item.caption, { src: item.saved.refUrl, caption: item.caption, widthPct: 100 });
        });

        if (idx !== -1) {
          var anchorBlk = state.blocks[idx];
          var isEmptyPara = anchorBlk.type === 'paragraph' && !anchorBlk.text.trim();
          if (isEmptyPara && options.replaceIfEmpty !== false) {
            state.blocks.splice.apply(state.blocks, [idx, 1].concat(newBlocks));
          } else {
            state.blocks.splice.apply(state.blocks, [idx + 1, 0].concat(newBlocks));
          }
        } else {
          var lastBlk = state.blocks[state.blocks.length - 1];
          if (lastBlk && lastBlk.type === 'paragraph' && !lastBlk.text.trim()) {
            state.blocks.splice.apply(state.blocks, [state.blocks.length - 1, 1].concat(newBlocks));
          } else {
            state.blocks = state.blocks.concat(newBlocks);
          }
        }

        var lastInserted = newBlocks[newBlocks.length - 1];
        state.focusedBlockId = lastInserted.id;
        state.lastFocusedBlockId = lastInserted.id;
        closeSlashMenu();
        closeBlockMenu();
        persistFromBlocks();
        renderCanvas();

        if (rootEl) {
          var insertedRow = rootEl.querySelector('[data-blk-id="' + lastInserted.id + '"]');
          if (insertedRow && typeof insertedRow.scrollIntoView === 'function') {
            try { insertedRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err) {}
          }
        }
      }

      var sizeStr = (typeof global.DSNoteImages.formatBytes === 'function') ? global.DSNoteImages.formatBytes(totalBytes) : '';
      var okMsg = '已插入 ' + results.length + ' 张图片' + (sizeStr ? '（' + sizeStr + '）' : '') + (usedFallback ? ' · 内联兜底' : '');
      notify(okMsg, 'success');
      if (errors.length) {
        notify('另有 ' + errors.length + ' 张图片未能处理：' + (errors[0].message || '格式异常'), 'warn');
      }
      return results;
    });
  }

  function isOtherModalOpen() {
    var sm = document.getElementById('search-modal');
    var srvM = document.getElementById('server-modal');
    var bmOpen = global.DSBookmarksView && typeof global.DSBookmarksView.isOpen === 'function' && global.DSBookmarksView.isOpen();
    return Boolean(bmOpen || (sm && !sm.classList.contains('hidden')) || (srvM && !srvM.classList.contains('hidden')));
  }

  function isEditableOutsideDrawer(el) {
    if (!el || !el.tagName) return false;
    if (rootEl && rootEl.contains(el)) return false;
    var tag = el.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
  }

  function findClosestBlockIdFromNode(node) {
    if (!node || !node.closest) return null;
    var row = node.closest('[data-blk-id]');
    return row ? row.getAttribute('data-blk-id') : null;
  }

  function handlePasteEvent(ev) {
    if (!state.open || state.lightbox.open) return;
    if (!ev || ev.__dsNoteImgHandled) return;
    if (!global.DSNoteImages || typeof global.DSNoteImages.extractImageFiles !== 'function') return;

    var files = global.DSNoteImages.extractImageFiles(ev.clipboardData);
    if (!files.length) return;

    var inDrawer = Boolean(rootEl && ev.target && rootEl.contains(ev.target));
    if (!inDrawer) {
      if (isOtherModalOpen() || isEditableOutsideDrawer(ev.target)) return;
    }

    ev.__dsNoteImgHandled = true;
    ev.preventDefault();
    ev.stopPropagation();

    if (state.editorMode === 'source') {
      var srcTa = rootEl ? rootEl.querySelector('#dn-source-textarea') : null;
      var activeIsSrc = srcTa && (ev.target === srcTa || document.activeElement === srcTa);
      insertImageFiles(files, {
        source: 'paste',
        mode: 'source',
        selStart: activeIsSrc ? srcTa.selectionStart : (srcTa ? srcTa.value.length : null),
        selEnd: activeIsSrc ? srcTa.selectionEnd : (srcTa ? srcTa.value.length : null)
      });
    } else {
      var targetBid = findClosestBlockIdFromNode(ev.target) || state.focusedBlockId || state.lastFocusedBlockId;
      insertImageFiles(files, {
        source: 'paste',
        mode: 'blocks',
        blockId: targetBid,
        replaceIfEmpty: true
      });
    }
  }

  function isExternalFileDrag(ev) {
    if (state.dragBlockId) return false;
    if (!ev || !ev.dataTransfer) return false;
    if (global.DSNoteImages && typeof global.DSNoteImages.hasFileDrag === 'function') {
      if (!global.DSNoteImages.hasFileDrag(ev.dataTransfer)) return false;
    } else {
      var types = ev.dataTransfer.types;
      if (!types) return false;
      var hasFiles = typeof types.contains === 'function' ? types.contains('Files') : Array.prototype.indexOf.call(types, 'Files') !== -1;
      if (!hasFiles) return false;
    }
    var dtTypes = ev.dataTransfer.types;
    if (dtTypes) {
      var isInternal = typeof dtTypes.contains === 'function'
        ? dtTypes.contains('application/x-ds-note-block')
        : Array.prototype.indexOf.call(dtTypes, 'application/x-ds-note-block') !== -1;
      if (isInternal) return false;
    }
    return true;
  }

  function showDropOverlay() {
    if (!rootEl) return;
    var ov = rootEl.querySelector('#dn-drop-overlay');
    if (ov) ov.classList.remove('hidden');
    rootEl.classList.add('is-file-dragover');
  }

  function hideDropOverlay() {
    state.dragFileDepth = 0;
    if (!rootEl) return;
    var ov = rootEl.querySelector('#dn-drop-overlay');
    if (ov) ov.classList.add('hidden');
    rootEl.classList.remove('is-file-dragover');
  }

  /* ------------------------------------------------------------------------
     块级操作：增 / 删 / 移 / 转 / 拖拽排序
     ------------------------------------------------------------------------ */
  function findBlockIndex(id) {
    for (var i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].id === id) return i;
    }
    return -1;
  }

  function focusBlockById(id, caretPos) {
    state.focusedBlockId = id;
    state.lastFocusedBlockId = id;
    renderCanvas();
    if (!rootEl) return;
    var ta = rootEl.querySelector('[data-blk-input="' + id + '"]');
    if (ta) {
      ta.focus();
      var pos = caretPos === 'end' ? ta.value.length : (typeof caretPos === 'number' ? Math.max(0, Math.min(ta.value.length, caretPos)) : ta.value.length);
      try { ta.setSelectionRange(pos, pos); } catch (e) {}
      if (ta.classList && ta.classList.contains('vs-editor-ta')) {
        if (activeCodeEditor && activeCodeEditor.textarea === ta) {
          activeCodeEditor.sync();
        }
      } else {
        autoResizeTextarea(ta);
      }
      return;
    }
    var capInput = rootEl.querySelector('[data-img-caption="' + id + '"]');
    if (capInput) {
      capInput.focus();
      var cPos = caretPos === 'end' ? capInput.value.length : (typeof caretPos === 'number' ? Math.max(0, Math.min(capInput.value.length, caretPos)) : capInput.value.length);
      try { capInput.setSelectionRange(cPos, cPos); } catch (e) {}
    }
  }

  function transformBlock(id, newType, clearText) {
    var idx = findBlockIndex(id);
    if (idx === -1) return;
    var blk = state.blocks[idx];
    blk.type = newType;
    if (clearText) blk.text = '';
    if (newType === 'todo' && blk.checked === undefined) blk.checked = false;
    if (newType === 'code' && !blk.lang) blk.lang = 'cpp';
    if (newType === 'divider') {
      blk.text = '';
      var after = makeBlock('paragraph', '');
      state.blocks.splice(idx + 1, 0, after);
      persistFromBlocks();
      focusBlockById(after.id, 0);
      return;
    }
    persistFromBlocks();
    focusBlockById(blk.id, 'end');
  }

  function insertBlockAfter(id, newType, text) {
    var idx = findBlockIndex(id);
    var nb = makeBlock(newType || 'paragraph', text || '');
    if (idx === -1) state.blocks.push(nb);
    else state.blocks.splice(idx + 1, 0, nb);
    if (nb.type === 'divider') {
      var p = makeBlock('paragraph', '');
      state.blocks.splice(findBlockIndex(nb.id) + 1, 0, p);
      persistFromBlocks();
      focusBlockById(p.id, 0);
      return;
    }
    persistFromBlocks();
    focusBlockById(nb.id, 0);
  }

  function deleteBlock(id) {
    var idx = findBlockIndex(id);
    if (idx === -1) return;
    var removed = state.blocks[idx];
    var removedImgSrc = (removed && removed.type === 'image') ? removed.src : '';
    if (state.blocks.length === 1) {
      state.blocks[0] = makeBlock('paragraph', '');
      persistFromBlocks();
      if (removedImgSrc) maybeDeleteOrphanImage(removedImgSrc);
      focusBlockById(state.blocks[0].id, 0);
      return;
    }
    state.blocks.splice(idx, 1);
    var target = state.blocks[Math.max(0, idx - 1)];
    persistFromBlocks();
    if (removedImgSrc) maybeDeleteOrphanImage(removedImgSrc);
    focusBlockById(target.id, 'end');
  }

  function moveBlock(id, delta) {
    var idx = findBlockIndex(id);
    var nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= state.blocks.length) return;
    var item = state.blocks.splice(idx, 1)[0];
    state.blocks.splice(nextIdx, 0, item);
    persistFromBlocks();
    renderCanvas();
  }

  function duplicateBlock(id) {
    var idx = findBlockIndex(id);
    if (idx === -1) return;
    var src = state.blocks[idx];
    var copy = makeBlock(src.type, src.text, {
      checked: src.checked,
      lang: src.lang,
      src: src.src,
      caption: src.caption,
      widthPct: src.widthPct
    });
    state.blocks.splice(idx + 1, 0, copy);
    persistFromBlocks();
    focusBlockById(copy.id, 'end');
  }

  function reorderBlock(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    var fromIdx = findBlockIndex(fromId);
    var toIdx = findBlockIndex(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    var moved = state.blocks.splice(fromIdx, 1)[0];
    state.blocks.splice(toIdx, 0, moved);
    persistFromBlocks();
    renderCanvas();
  }

  /* ------------------------------------------------------------------------
     Notion `/` 斜杠菜单 & 块操作菜单
     ------------------------------------------------------------------------ */
  function getFilteredSlashItems() {
    var q = (state.slash.query || '').trim().toLowerCase();
    if (!q) return BLOCK_TYPES;
    return BLOCK_TYPES.filter(function (item) {
      return (item.type + ' ' + item.label + ' ' + item.desc + ' ' + item.keywords).toLowerCase().indexOf(q) !== -1;
    });
  }

  function openSlashMenu(blockId, query, insertBelow) {
    state.blockMenu.open = false;
    state.slash = {
      open: true,
      blockId: blockId,
      query: query || '',
      activeIdx: 0,
      insertBelow: Boolean(insertBelow)
    };
    renderFloatingMenus();
  }

  function closeSlashMenu() {
    if (!state.slash.open) return;
    state.slash.open = false;
    renderFloatingMenus();
  }

  function applySlashItem(item) {
    if (!item) return;
    var bid = state.slash.blockId;
    var insertBelow = state.slash.insertBelow;
    state.slash.open = false;
    renderFloatingMenus();

    var idx = findBlockIndex(bid);

    if (item.type === 'image') {
      if (!insertBelow && idx !== -1 && state.blocks[idx].type !== 'image') {
        var imgTrigBlk = state.blocks[idx];
        imgTrigBlk.text = imgTrigBlk.text.replace(/(?:^|\s)\/[^\s]*$/, '').trim();
        persistFromBlocks();
        renderCanvas();
      }
      openImageFilePicker({
        mode: 'blocks',
        blockId: idx !== -1 ? bid : (state.blocks.length ? state.blocks[state.blocks.length - 1].id : null),
        replaceIfEmpty: !insertBelow
      });
      return;
    }

    if (idx === -1) {
      insertBlockAfter(state.blocks[state.blocks.length - 1].id, item.type, '');
      return;
    }

    if (insertBelow) {
      insertBlockAfter(bid, item.type, '');
    } else {
      // 清除块里触发斜杠菜单的 /query 片段
      var blk = state.blocks[idx];
      var cleaned = blk.text.replace(/(?:^|\s)\/[^\s]*$/, '').trim();
      blk.text = cleaned;
      transformBlock(bid, item.type, false);
    }
  }

  function openBlockMenu(blockId) {
    state.slash.open = false;
    if (state.blockMenu.open && state.blockMenu.blockId === blockId) {
      state.blockMenu.open = false;
    } else {
      state.blockMenu = { open: true, blockId: blockId };
    }
    renderFloatingMenus();
  }

  function closeBlockMenu() {
    if (!state.blockMenu.open) return;
    state.blockMenu.open = false;
    renderFloatingMenus();
  }

  function renderFloatingMenus() {
    if (!rootEl) return;
    var slashEl = rootEl.querySelector('#dn-slash-menu');
    var blkMenuEl = rootEl.querySelector('#dn-block-menu');

    // 1. 斜杠命令菜单
    if (slashEl) {
      if (!state.slash.open) {
        slashEl.classList.add('hidden');
        slashEl.innerHTML = '';
      } else {
        var items = getFilteredSlashItems();
        if (state.slash.activeIdx >= items.length) state.slash.activeIdx = 0;
        slashEl.classList.remove('hidden');
        slashEl.innerHTML =
          '<div class="dn-menu-head">⚡ 插入或转换块' + (state.slash.query ? ' · 筛选 “' + escapeHtml(state.slash.query) + '”' : '') + '</div>' +
          (items.length
            ? items.map(function (it, idx) {
                return (
                  '<button type="button" class="dn-slash-item' + (idx === state.slash.activeIdx ? ' active' : '') + '" data-slash-idx="' + idx + '">' +
                    '<span class="dn-slash-ico">' + escapeHtml(it.icon) + '</span>' +
                    '<span class="dn-slash-info"><span class="dn-slash-lbl">' + escapeHtml(it.label) + '</span><span class="dn-slash-desc">' + escapeHtml(it.desc) + '</span></span>' +
                    '<kbd class="kbd">' + escapeHtml(it.shortcut) + '</kbd>' +
                  '</button>'
                );
              }).join('')
            : '<div class="dn-menu-empty">无匹配块类型，按 Esc 关闭</div>');

        positionMenuNearBlock(slashEl, state.slash.blockId, false);
        slashEl.querySelectorAll('[data-slash-idx]').forEach(function (btn) {
          btn.addEventListener('mousedown', function (ev) {
            ev.preventDefault();
            applySlashItem(items[Number(btn.getAttribute('data-slash-idx'))]);
          });
        });
      }
    }

    // 2. 块操作手柄菜单
    if (blkMenuEl) {
      if (!state.blockMenu.open) {
        blkMenuEl.classList.add('hidden');
        blkMenuEl.innerHTML = '';
      } else {
        var bid = state.blockMenu.blockId;
        var bIdx = findBlockIndex(bid);
        if (bIdx === -1) {
          blkMenuEl.classList.add('hidden');
          return;
        }
        var curBlk = state.blocks[bIdx];
        var curType = curBlk.type;
        blkMenuEl.classList.remove('hidden');
        var extraMenuHtml = '';
        if (curType === 'image') {
          var curW = normalizeImageWidth(curBlk.widthPct);
          extraMenuHtml =
            '<div class="dn-menu-head" style="margin-top:4px;">图片显示宽度</div>' +
            '<div class="dn-blk-act-row" style="grid-template-columns:repeat(3,1fr);border-bottom:none;padding-bottom:2px;">' +
              [50, 75, 100].map(function (w) {
                var lbl = w === 50 ? '小 50%' : (w === 75 ? '中 75%' : '满 100%');
                return '<button type="button" class="dn-blk-act' + (curW === w ? ' active' : '') + '" data-bm-width="' + w + '">' + lbl + '</button>';
              }).join('') +
            '</div>';
        } else {
          extraMenuHtml =
            '<div class="dn-menu-head" style="margin-top:4px;">转换为</div>' +
            '<div class="dn-turn-grid">' +
              BLOCK_TYPES.map(function (it) {
                return '<button type="button" class="dn-turn-btn' + (it.type === curType ? ' active' : '') + '" data-turn-type="' + it.type + '">' + escapeHtml(it.icon) + ' ' + escapeHtml(it.label) + '</button>';
              }).join('') +
            '</div>';
        }
        blkMenuEl.innerHTML =
          '<div class="dn-menu-head">⋮⋮ 块操作</div>' +
          '<div class="dn-blk-act-row">' +
            '<button type="button" class="dn-blk-act" data-bm-act="up"' + (bIdx === 0 ? ' disabled' : '') + '>↑ 上移</button>' +
            '<button type="button" class="dn-blk-act" data-bm-act="down"' + (bIdx === state.blocks.length - 1 ? ' disabled' : '') + '>↓ 下移</button>' +
            '<button type="button" class="dn-blk-act" data-bm-act="dup">⧉ 复制</button>' +
            '<button type="button" class="dn-blk-act danger" data-bm-act="del">🗑 删除</button>' +
          '</div>' +
          extraMenuHtml;

        positionMenuNearBlock(blkMenuEl, bid, true);
        blkMenuEl.querySelectorAll('[data-bm-act]').forEach(function (btn) {
          btn.addEventListener('mousedown', function (ev) {
            ev.preventDefault();
            var act = btn.getAttribute('data-bm-act');
            closeBlockMenu();
            if (act === 'up') moveBlock(bid, -1);
            else if (act === 'down') moveBlock(bid, 1);
            else if (act === 'dup') duplicateBlock(bid);
            else if (act === 'del') deleteBlock(bid);
          });
        });
        blkMenuEl.querySelectorAll('[data-bm-width]').forEach(function (btn) {
          btn.addEventListener('mousedown', function (ev) {
            ev.preventDefault();
            var w = Number(btn.getAttribute('data-bm-width'));
            closeBlockMenu();
            setImageBlockWidth(bid, w);
          });
        });
        blkMenuEl.querySelectorAll('[data-turn-type]').forEach(function (btn) {
          btn.addEventListener('mousedown', function (ev) {
            ev.preventDefault();
            var t = btn.getAttribute('data-turn-type');
            closeBlockMenu();
            if (t === 'image') {
              openImageFilePicker({ mode: 'blocks', blockId: bid, replaceIfEmpty: true });
            } else {
              transformBlock(bid, t, false);
            }
          });
        });
      }
    }
  }

  function positionMenuNearBlock(menuEl, blockId, alignLeft) {
    if (!rootEl || !menuEl) return;
    var row = rootEl.querySelector('[data-blk-id="' + blockId + '"]');
    var drawerRect = rootEl.getBoundingClientRect();
    if (!row) {
      menuEl.style.left = '24px';
      menuEl.style.top = '96px';
      return;
    }
    var r = row.getBoundingClientRect();
    var left = alignLeft ? Math.max(12, r.left - drawerRect.left) : Math.max(44, r.left - drawerRect.left + 44);
    var maxLeft = Math.max(12, drawerRect.width - 280);
    menuEl.style.left = Math.min(left, maxLeft) + 'px';

    var spaceBelow = drawerRect.bottom - r.bottom;
    var menuH = Math.min(260, menuEl.scrollHeight || 220);
    if (spaceBelow >= menuH + 16) {
      menuEl.style.top = (r.bottom - drawerRect.top + 4) + 'px';
      menuEl.style.bottom = 'auto';
    } else {
      menuEl.style.top = 'auto';
      menuEl.style.bottom = Math.max(36, drawerRect.bottom - r.top + 4) + 'px';
    }
  }

  /* ------------------------------------------------------------------------
     块级画布渲染与源码模式渲染
     ------------------------------------------------------------------------ */
  function getPlaceholder(type) {
    var map = {
      paragraph: '输入文字，按 / 呼出块菜单，或直接输入 # / - / [] / ```cpp…',
      h1: '一级标题',
      h2: '二级标题',
      h3: '三级标题',
      ul: '列表要点…',
      ol: '步骤要点…',
      todo: '待办复习项…',
      quote: '摘录重点或经典原话…',
      callout: '记下易错点、核心口诀或复杂度提醒…',
      code: '// 输入 C++ 代码，Tab 缩进，Shift+Enter 跳出代码块'
    };
    return map[type] || '';
  }

  function renderCanvas() {
    if (!rootEl) return;
    var host = rootEl.querySelector('#dn-canvas');
    if (!host) return;
    destroyActiveCodeEditor();

    // 同步顶部模式按钮高亮
    rootEl.querySelectorAll('[data-dn-editor-mode]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-dn-editor-mode') === state.editorMode);
    });

    if (state.editorMode === 'source') {
      var md = serializeBlocksToMarkdown(state.blocks);
      host.innerHTML =
        '<div class="dn-source-wrap">' +
          '<textarea id="dn-source-textarea" class="dn-source-textarea" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder="在此粘贴或编辑原始 Markdown 源码，切回「✨ Notion 块编辑」自动解析为块…"></textarea>' +
        '</div>';
      var srcTa = host.querySelector('#dn-source-textarea');
      srcTa.value = md;
      srcTa.addEventListener('input', function () {
        state.blocks = parseMarkdownToBlocks(srcTa.value);
        persistCurrentMarkdown(srcTa.value);
      });
      srcTa.addEventListener('keydown', function (ev) {
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Tab' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          ev.preventDefault();
          if (handleSourceTab(srcTa, ev.shiftKey)) {
            state.blocks = parseMarkdownToBlocks(srcTa.value);
            persistCurrentMarkdown(srcTa.value);
          }
        }
      });
      updateStatsDisplay(md);
      return;
    }

    // Notion 块级渲染
    var olCounter = 0;
    var html = ['<div class="dn-blocks-list">'];
    for (var i = 0; i < state.blocks.length; i++) {
      var b = state.blocks[i];
      if (b.type === 'ol') olCounter++;
      else olCounter = 0;

      var isFocused = b.id === state.focusedBlockId;
      var innerHtml = '';

      if (b.type === 'divider') {
        innerHtml = '<div class="dn-blk-divider" data-blk-focus="' + b.id + '"><hr/></div>';
      } else if (b.type === 'image') {
        var imgW = normalizeImageWidth(b.widthPct);
        var capVal = b.caption != null ? b.caption : (b.text || '');
        var cachedSrc = (global.DSNoteImages && typeof global.DSNoteImages.getCachedUrl === 'function')
          ? global.DSNoteImages.getCachedUrl(b.src)
          : (b.src || '');
        innerHtml =
          '<figure class="dn-blk-image" data-img-blk="' + b.id + '">' +
            '<div class="dn-img-frame" style="width:' + imgW + '%;">' +
              '<div class="dn-img-toolbar" role="toolbar" aria-label="图片操作工具条">' +
                '<div class="dn-img-size-group">' +
                  '<button type="button" class="dn-img-tb-btn' + (imgW === 50 ? ' active' : '') + '" data-img-width="50" data-img-blk-id="' + b.id + '" title="小图 50%">50%</button>' +
                  '<button type="button" class="dn-img-tb-btn' + (imgW === 75 ? ' active' : '') + '" data-img-width="75" data-img-blk-id="' + b.id + '" title="中图 75%">75%</button>' +
                  '<button type="button" class="dn-img-tb-btn' + (imgW === 100 ? ' active' : '') + '" data-img-width="100" data-img-blk-id="' + b.id + '" title="满宽 100%">100%</button>' +
                '</div>' +
                '<span class="dn-img-tb-sep" aria-hidden="true"></span>' +
                '<button type="button" class="dn-img-tb-btn" data-img-zoom="' + b.id + '" title="全屏高清放大查看">🔍 放大</button>' +
                '<button type="button" class="dn-img-tb-btn" data-img-download="' + b.id + '" title="下载图片到本地">⬇</button>' +
                '<button type="button" class="dn-img-tb-btn danger" data-img-del="' + b.id + '" title="删除此图片">🗑</button>' +
              '</div>' +
              '<div class="dn-img-stage">' +
                '<img class="dn-img-el' + (cachedSrc ? ' is-loaded' : '') + '" data-img-el="' + b.id + '" data-img-src="' + escapeHtml(b.src || '') + '"' + (cachedSrc ? ' src="' + escapeHtml(cachedSrc) + '"' : '') + ' alt="' + escapeHtml(capVal || '笔记图片') + '" title="点击全屏高清放大" />' +
                '<div class="dn-img-loading' + (cachedSrc ? ' hidden' : '') + '"><span class="dn-img-spinner"></span>正在从本地图库恢复…</div>' +
                '<div class="dn-img-error hidden">🖼️ 图片加载失败或本地图库缓存已清理</div>' +
              '</div>' +
            '</div>' +
            '<figcaption class="dn-img-cap-wrap">' +
              '<input type="text" class="dn-img-caption" data-img-caption="' + b.id + '" value="' + escapeHtml(capVal) + '" placeholder="添加图片说明（可选）..." />' +
            '</figcaption>' +
          '</figure>';
      } else if (b.type === 'code') {
        var codeLang = b.lang || 'cpp';
        var langOpts = ['cpp', 'c', 'python', 'bash', 'text'].map(function (l) {
          return '<option value="' + l + '"' + (codeLang === l ? ' selected' : '') + '>' + l + '</option>';
        }).join('');
        var codeBodyHtml = '';
        if (isFocused) {
          if (global.DSCodeEditor && typeof global.DSCodeEditor.renderMarkup === 'function') {
            codeBodyHtml = global.DSCodeEditor.renderMarkup({
              wrapClass: 'dn-blk-code-editor',
              textareaClass: 'dn-blk-input dn-blk-code-ta',
              textareaAttrs: 'data-blk-input="' + b.id + '"',
              value: b.text || '',
              placeholder: getPlaceholder('code'),
              lang: codeLang,
              showGutter: true,
              autoResize: true,
              ariaLabel: '笔记代码块'
            });
          } else {
            codeBodyHtml = '<textarea class="dn-blk-input dn-blk-code-ta" data-blk-input="' + b.id + '" spellcheck="false" placeholder="' + escapeHtml(getPlaceholder('code')) + '">' + escapeHtml(b.text) + '</textarea>';
          }
        } else {
          var preInner = b.text
            ? (global.DSRenderer ? global.DSRenderer.highlightCode(b.text, codeLang) : escapeHtml(b.text))
            : '<span class="dn-blk-ph">' + escapeHtml(getPlaceholder('code')) + '</span>';
          codeBodyHtml = '<pre class="dn-blk-code-pre" data-blk-focus="' + b.id + '"><code>' + preInner + '</code></pre>';
        }
        innerHtml =
          '<div class="dn-blk-code">' +
            '<div class="dn-blk-code-head">' +
              '<select class="dn-code-lang-sel" data-code-lang="' + b.id + '" title="切换代码语言">' + langOpts + '</select>' +
              '<div style="display:flex;gap:6px;align-items:center;">' +
                '<span class="dn-code-hint">Shift+Enter 跳出</span>' +
                '<button type="button" class="md-copy-btn" data-blk-copy="' + b.id + '">📋 复制</button>' +
              '</div>' +
            '</div>' +
            codeBodyHtml +
          '</div>';
      } else {
        var prefix = '';
        if (b.type === 'ul') prefix = '<span class="dn-blk-bullet">•</span>';
        else if (b.type === 'ol') prefix = '<span class="dn-blk-num">' + olCounter + '.</span>';
        else if (b.type === 'todo') {
          prefix = '<input type="checkbox" class="dn-blk-chk" data-blk-chk="' + b.id + '"' + (b.checked ? ' checked' : '') + ' />';
        } else if (b.type === 'callout') {
          prefix = '<span class="dn-blk-callout-ico">💡</span>';
        }

        var contentEl = isFocused
          ? '<textarea class="dn-blk-input" rows="1" data-blk-input="' + b.id + '" placeholder="' + escapeHtml(getPlaceholder(b.type)) + '">' + escapeHtml(b.text) + '</textarea>'
          : '<div class="dn-blk-display' + (!b.text ? ' is-empty' : '') + '" data-blk-focus="' + b.id + '">' +
              (b.text ? renderInlineFormatted(b.text) : '<span class="dn-blk-ph">' + escapeHtml(getPlaceholder(b.type)) + '</span>') +
            '</div>';

        innerHtml =
          '<div class="dn-blk-content dn-type-' + b.type + (b.type === 'todo' && b.checked ? ' is-checked' : '') + '">' +
            prefix +
            '<div class="dn-blk-text-col">' + contentEl + '</div>' +
          '</div>';
      }

      html.push(
        '<div class="dn-blk-row' + (isFocused ? ' is-focused' : '') + '" data-blk-id="' + b.id + '">' +
          '<div class="dn-blk-handles">' +
            '<button type="button" class="dn-handle-btn" data-blk-plus="' + b.id + '" title="下方插入块 (/)">＋</button>' +
            '<button type="button" class="dn-handle-btn dn-drag-handle" draggable="true" data-blk-menu="' + b.id + '" title="点击打开块菜单 / 拖拽排序">⋮⋮</button>' +
          '</div>' +
          '<div class="dn-blk-main">' + innerHtml + '</div>' +
        '</div>'
      );
    }
    html.push('<button type="button" class="dn-add-bottom" id="dn-add-bottom">＋ 点击继续添加笔记块（或直接键入 / 呼出斜杠菜单 · Ctrl+V 粘贴截图）</button>');
    html.push('</div>');
    host.innerHTML = html.join('');

    bindCanvasEvents(host);
    hydrateImageBlocks(host);
    updateStatsDisplay();
    renderFloatingMenus();
  }

  function hydrateImageBlocks(host) {
    if (!host) return;
    host.querySelectorAll('img[data-img-el]').forEach(function (img) {
      var rawSrc = img.getAttribute('data-img-src') || '';
      var stage = img.closest('.dn-img-stage');
      var loadingEl = stage ? stage.querySelector('.dn-img-loading') : null;
      var errorEl = stage ? stage.querySelector('.dn-img-error') : null;

      function markLoaded() {
        img.classList.add('is-loaded');
        img.classList.remove('hidden');
        if (loadingEl) loadingEl.classList.add('hidden');
        if (errorEl) errorEl.classList.add('hidden');
      }

      function markError() {
        img.classList.add('hidden');
        if (loadingEl) loadingEl.classList.add('hidden');
        if (errorEl) errorEl.classList.remove('hidden');
      }

      img.addEventListener('load', markLoaded);
      img.addEventListener('error', markError);

      if (img.getAttribute('src')) {
        if (img.complete) {
          if (img.naturalWidth > 0) markLoaded();
          else markError();
        }
        return;
      }

      if (!rawSrc) {
        markError();
        return;
      }

      if (global.DSNoteImages && typeof global.DSNoteImages.resolveUrl === 'function') {
        global.DSNoteImages.resolveUrl(rawSrc).then(function (resolved) {
          if (!img.isConnected) return;
          if (!resolved) {
            markError();
            return;
          }
          img.src = resolved;
          if (img.complete && img.naturalWidth > 0) markLoaded();
        }).catch(function () {
          if (img.isConnected) markError();
        });
      } else {
        img.src = rawSrc;
      }
    });
  }

  function bindCanvasEvents(host) {
    // 点击未聚焦块 -> 聚焦编辑
    host.querySelectorAll('[data-blk-focus]').forEach(function (el) {
      el.addEventListener('click', function () {
        var bid = el.getAttribute('data-blk-focus');
        var idx = findBlockIndex(bid);
        if (idx !== -1 && state.blocks[idx].type === 'divider') {
          insertBlockAfter(bid, 'paragraph', '');
          return;
        }
        closeBlockMenu();
        closeSlashMenu();
        focusBlockById(bid, 'end');
      });
    });

    // 底部点击新增块
    var addBottom = host.querySelector('#dn-add-bottom');
    if (addBottom) {
      addBottom.addEventListener('click', function () {
        var last = state.blocks[state.blocks.length - 1];
        if (last && last.type === 'paragraph' && !last.text) {
          focusBlockById(last.id, 0);
        } else {
          insertBlockAfter(last ? last.id : null, 'paragraph', '');
        }
      });
    }

    // 待办复选框勾选
    host.querySelectorAll('[data-blk-chk]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var bid = chk.getAttribute('data-blk-chk');
        var idx = findBlockIndex(bid);
        if (idx !== -1) {
          state.blocks[idx].checked = chk.checked;
          persistFromBlocks();
          renderCanvas();
        }
      });
    });

    // 代码块语言切换 & 复制
    host.querySelectorAll('[data-code-lang]').forEach(function (sel) {
      var bid = sel.getAttribute('data-code-lang');
      sel.addEventListener('change', function () {
        var idx = findBlockIndex(bid);
        if (idx !== -1) {
          state.blocks[idx].lang = sel.value;
          persistFromBlocks();
          var row = host.querySelector('[data-blk-id="' + bid + '"]');
          if (state.focusedBlockId === bid && activeCodeEditor && row && row.contains(activeCodeEditor.textarea)) {
            activeCodeEditor.setLang(sel.value);
          } else {
            renderCanvas();
          }
        }
      });
      sel.addEventListener('blur', function () {
        if (state.focusedBlockId === bid) {
          scheduleBlockBlur(bid);
        }
      });
    });

    // 挂载聚焦代码块的 DSCodeEditor 实例
    if (global.DSCodeEditor && typeof global.DSCodeEditor.attach === 'function') {
      host.querySelectorAll('.dn-blk-code .vs-editor').forEach(function (editorRoot) {
        var ta = editorRoot.querySelector('[data-blk-input]');
        if (!ta) return;
        var bid = ta.getAttribute('data-blk-input');
        var idx = findBlockIndex(bid);
        if (idx === -1) return;
        var blk = state.blocks[idx];
        activeCodeEditor = global.DSCodeEditor.attach(editorRoot, {
          value: blk.text || '',
          lang: blk.lang || 'cpp',
          autoResize: true,
          minHeight: 92,
          onInput: function (val) {
            var curIdx = findBlockIndex(bid);
            if (curIdx === -1) return;
            state.blocks[curIdx].text = val;
            persistFromBlocks();
          },
          onKeyDown: function (ev, editorTa) {
            if (ev.key === 'Enter' && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) {
              ev.preventDefault();
              insertBlockAfter(bid, 'paragraph', '');
              return true;
            }
            if (ev.key === 'Backspace' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !editorTa.value && state.blocks.length > 1) {
              ev.preventDefault();
              deleteBlock(bid);
              return true;
            }
            return false;
          }
        });
      });
    }
    host.querySelectorAll('[data-blk-copy]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var idx = findBlockIndex(btn.getAttribute('data-blk-copy'));
        if (idx !== -1 && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(state.blocks[idx].text || '').then(function () {
            notify('代码已复制', 'success');
          }).catch(function () {});
        }
      });
    });

    // 图片块：宽度切换 / 灯箱放大 / 下载 / 删除 / 图注编辑
    host.querySelectorAll('[data-img-width]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var bid = btn.getAttribute('data-img-blk-id');
        var w = Number(btn.getAttribute('data-img-width'));
        setImageBlockWidth(bid, w);
      });
    });

    host.querySelectorAll('[data-img-zoom]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openLightbox(btn.getAttribute('data-img-zoom'));
      });
    });

    host.querySelectorAll('img[data-img-el]').forEach(function (img) {
      img.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openLightbox(img.getAttribute('data-img-el'));
      });
    });

    host.querySelectorAll('[data-img-download]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        downloadImageBlock(btn.getAttribute('data-img-download'));
      });
    });

    host.querySelectorAll('[data-img-del]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        deleteBlock(btn.getAttribute('data-img-del'));
        notify('已删除图片', 'info');
      });
    });

    host.querySelectorAll('[data-img-caption]').forEach(function (inp) {
      var bid = inp.getAttribute('data-img-caption');
      inp.addEventListener('focus', function () {
        state.focusedBlockId = bid;
        state.lastFocusedBlockId = bid;
        closeBlockMenu();
        closeSlashMenu();
        host.querySelectorAll('.dn-blk-row').forEach(function (r) {
          r.classList.toggle('is-focused', r.getAttribute('data-blk-id') === bid);
        });
      });
      inp.addEventListener('input', function () {
        var idx = findBlockIndex(bid);
        if (idx === -1) return;
        state.blocks[idx].caption = inp.value;
        state.blocks[idx].text = inp.value;
        var imgEl = host.querySelector('img[data-img-el="' + bid + '"]');
        if (imgEl) imgEl.alt = inp.value || '笔记图片';
        persistFromBlocks();
      });
      inp.addEventListener('keydown', function (ev) {
        var idx = findBlockIndex(bid);
        if (idx === -1) return;
        if (ev.key === 'Enter') {
          ev.preventDefault();
          insertBlockAfter(bid, 'paragraph', '');
          return;
        }
        if (ev.key === 'ArrowUp' && idx > 0) {
          ev.preventDefault();
          var prevIdx = idx - 1;
          while (prevIdx > 0 && state.blocks[prevIdx].type === 'divider') prevIdx--;
          if (state.blocks[prevIdx].type !== 'divider') focusBlockById(state.blocks[prevIdx].id, 'end');
          return;
        }
        if (ev.key === 'ArrowDown' && idx < state.blocks.length - 1) {
          ev.preventDefault();
          var nextIdx = idx + 1;
          while (nextIdx < state.blocks.length - 1 && state.blocks[nextIdx].type === 'divider') nextIdx++;
          if (state.blocks[nextIdx].type !== 'divider') focusBlockById(state.blocks[nextIdx].id, 0);
        }
      });
    });

    // 左侧 + / ⋮⋮ 手柄与拖拽排序
    host.querySelectorAll('[data-blk-plus]').forEach(function (btn) {
      btn.addEventListener('mousedown', function (ev) {
        ev.preventDefault();
        var bid = btn.getAttribute('data-blk-plus');
        var idx = findBlockIndex(bid);
        var isEmptyPara = idx !== -1 && state.blocks[idx].type === 'paragraph' && !state.blocks[idx].text.trim();
        openSlashMenu(bid, '', !isEmptyPara);
      });
    });

    host.querySelectorAll('[data-blk-menu]').forEach(function (btn) {
      var bid = btn.getAttribute('data-blk-menu');
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openBlockMenu(bid);
      });
      btn.addEventListener('dragstart', function (ev) {
        state.dragBlockId = bid;
        hideDropOverlay();
        closeBlockMenu();
        closeSlashMenu();
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = 'move';
          ev.dataTransfer.setData('application/x-ds-note-block', bid);
          ev.dataTransfer.setData('text/plain', bid);
        }
        var row = host.querySelector('[data-blk-id="' + bid + '"]');
        if (row) row.classList.add('is-dragging');
      });
      btn.addEventListener('dragend', function () {
        state.dragBlockId = null;
        host.querySelectorAll('.dn-blk-row').forEach(function (r) {
          r.classList.remove('is-dragging', 'is-drop-target');
        });
      });
    });

    host.querySelectorAll('.dn-blk-row').forEach(function (row) {
      var targetId = row.getAttribute('data-blk-id');
      row.addEventListener('dragover', function (ev) {
        if (!state.dragBlockId || state.dragBlockId === targetId) return;
        ev.preventDefault();
        row.classList.add('is-drop-target');
      });
      row.addEventListener('dragleave', function () {
        row.classList.remove('is-drop-target');
      });
      row.addEventListener('drop', function (ev) {
        if (!state.dragBlockId) return;
        ev.preventDefault();
        ev.stopPropagation();
        row.classList.remove('is-drop-target');
        if (state.dragBlockId !== targetId) {
          reorderBlock(state.dragBlockId, targetId);
        }
        state.dragBlockId = null;
      });
    });

    // 当前聚焦块的 textarea 输入与实时 Markdown 快捷键触发
    host.querySelectorAll('[data-blk-input]').forEach(function (ta) {
      var bid = ta.getAttribute('data-blk-input');
      var initIdx = findBlockIndex(bid);
      var initBlk = initIdx !== -1 ? state.blocks[initIdx] : null;
      if (initBlk && initBlk.type === 'code' && ta.classList && ta.classList.contains('vs-editor-ta')) {
        ta.addEventListener('blur', function () {
          scheduleBlockBlur(bid);
        });
        return;
      }

      autoResizeTextarea(ta);

      ta.addEventListener('input', function () {
        var idx = findBlockIndex(bid);
        if (idx === -1) return;
        var blk = state.blocks[idx];
        var val = ta.value;
        blk.text = val;
        autoResizeTextarea(ta);

        // 非代码块内检测实时 Markdown 前缀触发变形
        if (blk.type !== 'code') {
          var transformed = tryMarkdownShortcutTransform(blk, val);
          if (transformed) {
            closeSlashMenu();
            return;
          }

          // 检测 `/` 斜杠命令触发（开头或空格后的 `/关键词`）
          var beforeCaret = val.slice(0, ta.selectionStart || val.length);
          var slashMatch = beforeCaret.match(/(?:^|\s)\/([^\s/]*)$/);
          if (slashMatch) {
            openSlashMenu(bid, slashMatch[1] || '', false);
          } else if (state.slash.open && state.slash.blockId === bid) {
            closeSlashMenu();
          }
        }

        persistFromBlocks();
      });

      ta.addEventListener('keydown', function (ev) {
        var idx = findBlockIndex(bid);
        if (idx === -1) return;
        var blk = state.blocks[idx];

        // 1. 斜杠菜单键盘导航优先
        if (state.slash.open && state.slash.blockId === bid) {
          var items = getFilteredSlashItems();
          if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            if (items.length) state.slash.activeIdx = (state.slash.activeIdx + 1) % items.length;
            renderFloatingMenus();
            return;
          }
          if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            if (items.length) state.slash.activeIdx = (state.slash.activeIdx - 1 + items.length) % items.length;
            renderFloatingMenus();
            return;
          }
          if (ev.key === 'Enter' && items.length) {
            ev.preventDefault();
            applySlashItem(items[state.slash.activeIdx] || items[0]);
            return;
          }
          if (ev.key === 'Escape') {
            ev.preventDefault();
            ev.stopPropagation();
            closeSlashMenu();
            return;
          }
        }

        // 2. 行内格式快捷键 Ctrl+B / Ctrl+I / Ctrl+E
        if ((ev.ctrlKey || ev.metaKey) && blk.type !== 'code') {
          var k = ev.key.toLowerCase();
          if (k === 'b' || k === 'i' || k === 'e') {
            ev.preventDefault();
            var wrap = k === 'b' ? '**' : (k === 'i' ? '*' : '`');
            wrapSelection(ta, blk, wrap);
            return;
          }
        }

        // 3. 代码块 Tab 4空格 & Shift+Enter / Ctrl+Enter 跳出
        if (blk.type === 'code') {
          if (ev.key === 'Tab') {
            ev.preventDefault();
            var s = ta.selectionStart, e = ta.selectionEnd;
            ta.value = ta.value.slice(0, s) + '    ' + ta.value.slice(e);
            ta.selectionStart = ta.selectionEnd = s + 4;
            blk.text = ta.value;
            autoResizeTextarea(ta);
            persistFromBlocks();
            return;
          }
          if (ev.key === 'Enter' && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) {
            ev.preventDefault();
            insertBlockAfter(bid, 'paragraph', '');
            return;
          }
          if (ev.key === 'Backspace' && !ta.value && state.blocks.length > 1) {
            ev.preventDefault();
            deleteBlock(bid);
            return;
          }
          return;
        }

        // 4. Enter 新建下一块（列表/待办自动延续，空项退回段落）
        if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          var pos = ta.selectionStart;
          var val = ta.value;
          if ((blk.type === 'ul' || blk.type === 'ol' || blk.type === 'todo') && !val.trim()) {
            transformBlock(bid, 'paragraph', true);
            return;
          }
          var head = val.slice(0, pos);
          var tail = val.slice(pos);
          blk.text = head;
          var nextType = (blk.type === 'ul' || blk.type === 'ol' || blk.type === 'todo') ? blk.type : 'paragraph';
          insertBlockAfter(bid, nextType, tail);
          return;
        }

        // 5. Backspace 退回段落或删除空块
        if (ev.key === 'Backspace' && ta.selectionStart === 0 && ta.selectionEnd === 0) {
          if (blk.type !== 'paragraph') {
            ev.preventDefault();
            transformBlock(bid, 'paragraph', false);
            return;
          }
          if (!ta.value && state.blocks.length > 1) {
            ev.preventDefault();
            deleteBlock(bid);
            return;
          }
          if (idx > 0 && state.blocks[idx - 1].type !== 'divider' && state.blocks[idx - 1].type !== 'code' && state.blocks[idx - 1].type !== 'image') {
            ev.preventDefault();
            var prev = state.blocks[idx - 1];
            var mergeCaret = prev.text.length;
            prev.text += blk.text;
            state.blocks.splice(idx, 1);
            persistFromBlocks();
            focusBlockById(prev.id, mergeCaret);
            return;
          }
        }

        // 6. ArrowUp / ArrowDown 块间顺畅移动
        if (ev.key === 'ArrowUp' && idx > 0) {
          var upTextBefore = ta.value.slice(0, ta.selectionStart);
          if (upTextBefore.indexOf('\n') === -1) {
            ev.preventDefault();
            var prevIdx = idx - 1;
            while (prevIdx > 0 && state.blocks[prevIdx].type === 'divider') prevIdx--;
            if (state.blocks[prevIdx].type !== 'divider') focusBlockById(state.blocks[prevIdx].id, 'end');
          }
        } else if (ev.key === 'ArrowDown' && idx < state.blocks.length - 1) {
          var downTextAfter = ta.value.slice(ta.selectionEnd);
          if (downTextAfter.indexOf('\n') === -1) {
            ev.preventDefault();
            var nextIdx = idx + 1;
            while (nextIdx < state.blocks.length - 1 && state.blocks[nextIdx].type === 'divider') nextIdx++;
            if (state.blocks[nextIdx].type !== 'divider') focusBlockById(state.blocks[nextIdx].id, 0);
          }
        }
      });

      ta.addEventListener('blur', function () {
        scheduleBlockBlur(bid);
      });
    });
  }

  function wrapSelection(ta, blk, wrap) {
    var s = ta.selectionStart;
    var e = ta.selectionEnd;
    var val = ta.value;
    var sel = val.slice(s, e) || (wrap === '`' ? 'code' : '重点');
    ta.value = val.slice(0, s) + wrap + sel + wrap + val.slice(e);
    blk.text = ta.value;
    ta.setSelectionRange(s + wrap.length, s + wrap.length + sel.length);
    autoResizeTextarea(ta);
    persistFromBlocks();
  }

  function tryMarkdownShortcutTransform(blk, val) {
    if (blk.type === 'paragraph') {
      if (/^#\s/.test(val)) { blk.text = val.slice(2); transformBlock(blk.id, 'h1', false); return true; }
      if (/^##\s/.test(val)) { blk.text = val.slice(3); transformBlock(blk.id, 'h2', false); return true; }
      if (/^###\s/.test(val)) { blk.text = val.slice(4); transformBlock(blk.id, 'h3', false); return true; }
      if (/^(?:\[\]|\[ \])\s/.test(val)) { blk.text = val.replace(/^(?:\[\]|\[ \])\s/, ''); blk.checked = false; transformBlock(blk.id, 'todo', false); return true; }
      if (/^\[[xX]\]\s/.test(val)) { blk.text = val.replace(/^\[[xX]\]\s/, ''); blk.checked = true; transformBlock(blk.id, 'todo', false); return true; }
      if (/^[-*]\s/.test(val)) { blk.text = val.slice(2); transformBlock(blk.id, 'ul', false); return true; }
      if (/^\d+\.\s/.test(val)) { blk.text = val.replace(/^\d+\.\s/, ''); transformBlock(blk.id, 'ol', false); return true; }
      if (/^>\s/.test(val)) { blk.text = val.slice(2); transformBlock(blk.id, 'quote', false); return true; }
      if (/^!\s/.test(val)) { blk.text = val.slice(2); transformBlock(blk.id, 'callout', false); return true; }
      var codeTrig = val.match(/^```([a-zA-Z0-9_+-]*)(?:\s|$)/);
      if (codeTrig && (val.length > 3 || val === '```')) {
        blk.lang = codeTrig[1] || 'cpp';
        blk.text = '';
        transformBlock(blk.id, 'code', false);
        return true;
      }
      if (val === '---') {
        transformBlock(blk.id, 'divider', true);
        return true;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------------------
     导出 .md（自动内嵌 IndexedDB 图片为 data URL）与 拖拽调高
     ------------------------------------------------------------------------ */
  function exportCurrentChapter() {
    var content = serializeBlocksToMarkdown(state.blocks);
    if (state.editorMode === 'source' && rootEl) {
      var srcTa = rootEl.querySelector('#dn-source-textarea');
      if (srcTa) content = srcTa.value;
    }
    if (!content.trim()) {
      notify('当前章节还没有笔记内容可导出', 'warn');
      return Promise.resolve();
    }
    var rawMd = '# 📝 学习笔记 · ' + getChapterTitle(state.chapterId) + '\n\n' + content + '\n';
    var resolver = (global.DSNoteImages && typeof global.DSNoteImages.resolveMarkdownForExport === 'function')
      ? global.DSNoteImages.resolveMarkdownForExport(rawMd)
      : Promise.resolve(rawMd);
    return resolver.then(function (resolvedMd) {
      downloadMd('学习笔记_' + state.chapterId + '.md', resolvedMd);
      notify('已导出本章笔记 .md（含内嵌图片）', 'success');
    }).catch(function () {
      downloadMd('学习笔记_' + state.chapterId + '.md', rawMd);
      notify('已导出本章笔记 .md', 'success');
    });
  }

  function exportAllNotes() {
    if (state.open) {
      if (state.editorMode === 'source' && rootEl) {
        var srcTa = rootEl.querySelector('#dn-source-textarea');
        if (srcTa) persistCurrentMarkdown(srcTa.value);
      } else {
        persistFromBlocks();
      }
    }
    var list = getChapters();
    var sections = [];
    list.forEach(function (c) {
      var txt = getNote(c.id).trim();
      if (txt) sections.push('## ' + (c.title || c.shortTitle || c.id) + '\n\n' + txt);
    });
    if (!sections.length) {
      notify('全书还没有已记录的个人笔记', 'warn');
      return Promise.resolve();
    }
    var rawMd = '# 📚 《数据结构与算法》全书个人学习笔记汇总\n\n> 导出时间：' + new Date().toLocaleString() + '\n\n---\n\n' + sections.join('\n\n---\n\n') + '\n';
    var filename = '数据结构与算法_全部个人笔记_' + new Date().toISOString().slice(0, 10) + '.md';
    var resolver = (global.DSNoteImages && typeof global.DSNoteImages.resolveMarkdownForExport === 'function')
      ? global.DSNoteImages.resolveMarkdownForExport(rawMd)
      : Promise.resolve(rawMd);
    return resolver.then(function (resolvedMd) {
      downloadMd(filename, resolvedMd);
      notify('已导出全部 ' + sections.length + ' 章个人笔记 .md（含内嵌图片）', 'success');
    }).catch(function () {
      downloadMd(filename, rawMd);
      notify('已导出全部 ' + sections.length + ' 章个人笔记 .md', 'success');
    });
  }

  function bindDragResize(handleEl) {
    if (!handleEl) return;
    var dragging = false;
    var startY = 0;
    var startH = 0;

    function onMove(ev) {
      if (!dragging || !rootEl) return;
      var clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
      var nextH = clampHeight(startH + (startY - clientY));
      state.expanded = false;
      state.savedHeightPx = nextH;
      rootEl.style.height = nextH + 'px';
      var expBtn = rootEl.querySelector('#dn-btn-expand');
      if (expBtn) expBtn.textContent = '↕ 展开';
    }
    function onEnd() {
      if (!dragging) return;
      dragging = false;
      document.body.style.userSelect = '';
      if (state.savedHeightPx >= 340) localStorage.setItem(HEIGHT_KEY, String(state.savedHeightPx));
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    }
    function onStart(ev) {
      if (!rootEl) return;
      ev.preventDefault();
      dragging = true;
      startY = ev.touches ? ev.touches[0].clientY : ev.clientY;
      startH = rootEl.getBoundingClientRect().height;
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onEnd);
    }
    handleEl.addEventListener('mousedown', onStart);
    handleEl.addEventListener('touchstart', onStart, { passive: false });
  }

  /* ------------------------------------------------------------------------
     构建 DOM 与生命周期
     ------------------------------------------------------------------------ */
  function ensureDom() {
    if (rootEl && fabGroupEl) return;

    // 右下角并排悬浮胶囊组：⭐ 收藏 (N) + 📝 笔记
    fabGroupEl = document.createElement('div');
    fabGroupEl.id = 'ds-fab-group';
    fabGroupEl.className = 'dn-fab-group';
    fabGroupEl.innerHTML =
      '<button type="button" id="ds-bookmarks-fab" class="dn-fab dn-fab-bm" title="打开我的收藏本 (Alt+B)">' +
        '<span>⭐</span><span>收藏</span><span class="dn-fab-badge" id="ds-fab-bm-count">0</span>' +
      '</button>' +
      '<button type="button" id="ds-notes-fab" class="dn-fab dn-fab-note" title="打开 Notion 风格个人笔记 (Alt+N)">' +
        '<span>📝</span><span>笔记</span><span class="dn-fab-dot hidden" aria-hidden="true"></span>' +
      '</button>';
    document.body.appendChild(fabGroupEl);

    fabGroupEl.querySelector('#ds-notes-fab').addEventListener('click', function () { open(); });
    fabGroupEl.querySelector('#ds-bookmarks-fab').addEventListener('click', function () {
      if (global.DSBookmarksView && typeof global.DSBookmarksView.toggle === 'function') {
        global.DSBookmarksView.toggle();
      }
    });

    // 底部居中 Notion 块级笔记抽屉（无遮罩层，上半屏可自由滚动）
    rootEl = document.createElement('section');
    rootEl.id = 'ds-notes-drawer';
    rootEl.className = 'dn-drawer hidden';
    rootEl.setAttribute('role', 'region');
    rootEl.setAttribute('aria-label', 'Notion 风格个人笔记工作台');
    rootEl.setAttribute('tabindex', '-1');
    rootEl.innerHTML =
      '<div class="dn-drag-bar" id="dn-drag-handle" title="上下拖拽调整笔记窗口高度"><span class="dn-drag-pill"></span></div>' +
      '<div class="dn-header">' +
        '<div class="dn-header-left">' +
          '<span class="dn-title">📝 Notion 笔记</span>' +
          '<select id="dn-chapter-select" class="dn-chapter-select" title="切换章节笔记"></select>' +
          '<span class="dn-save-status" id="dn-save-status">✓ 已同步</span>' +
        '</div>' +
        '<div class="dn-mode-group">' +
          '<button type="button" class="dn-mode-btn active" data-dn-editor-mode="blocks">✨ Notion 块编辑</button>' +
          '<button type="button" class="dn-mode-btn" data-dn-editor-mode="source">&lt;/&gt; Markdown 源码</button>' +
        '</div>' +
        '<div class="dn-header-right">' +
          '<button type="button" class="btn btn-sm dn-btn-img" id="dn-insert-image" title="插入本地图片（亦支持 Ctrl+V 直接粘贴截图或拖放图片）">🖼️ 插图</button>' +
          '<button type="button" class="btn btn-sm" id="dn-export-one" title="导出本章 .md（自动内嵌图片）">⬇ 导出</button>' +
          '<button type="button" class="btn btn-sm" id="dn-export-all" title="导出全书全部笔记 .md（自动内嵌图片）">📦 全部</button>' +
          '<button type="button" class="btn btn-sm" id="dn-btn-expand" title="展开 / 还原高度">↕ 展开</button>' +
          '<button type="button" class="btn btn-sm" id="dn-btn-close" title="收起笔记 (Esc / Alt+N)">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="dn-canvas" id="dn-canvas"></div>' +
      '<div class="dn-drop-overlay hidden" id="dn-drop-overlay" aria-hidden="true">' +
        '<div class="dn-drop-card">' +
          '<span class="dn-drop-ico">🖼️</span>' +
          '<strong>释放即可插入图片到笔记</strong>' +
          '<span>支持 PNG / JPG / WebP / GIF · 智能压缩并持久化至本地图库</span>' +
        '</div>' +
      '</div>' +
      '<input type="file" id="dn-image-file-input" class="hidden" accept="image/*" multiple />' +
      '<div class="dn-slash-menu hidden" id="dn-slash-menu"></div>' +
      '<div class="dn-block-menu hidden" id="dn-block-menu"></div>' +
      '<div class="dn-footer">' +
        '<span id="dn-stats">1 块 · 0 字</span>' +
        '<span><kbd class="kbd">Ctrl+V</kbd> 粘图 · 拖放图片 · <kbd class="kbd">/</kbd> 斜杠菜单 · <kbd class="kbd"># </kbd>标题 · <kbd class="kbd">[] </kbd>待办 · <kbd class="kbd">Alt+N</kbd> 开/关</span>' +
      '</div>';

    document.body.appendChild(rootEl);

    // 全屏高清图片灯箱（直接挂到 body 避免被抽屉 transform / overflow 裁剪）
    lightboxEl = document.createElement('div');
    lightboxEl.id = 'dn-image-lightbox';
    lightboxEl.className = 'dn-lightbox hidden';
    lightboxEl.setAttribute('role', 'dialog');
    lightboxEl.setAttribute('aria-modal', 'true');
    lightboxEl.setAttribute('aria-label', '笔记图片高清预览');
    lightboxEl.innerHTML =
      '<div class="dn-lightbox-topbar">' +
        '<div class="dn-lightbox-meta">' +
          '<span class="dn-lightbox-title" id="dn-lightbox-title">🖼️ 图片预览</span>' +
          '<span class="dn-lightbox-dims" id="dn-lightbox-dims"></span>' +
        '</div>' +
        '<div class="dn-lightbox-actions">' +
          '<button type="button" class="dn-lightbox-btn" id="dn-lightbox-download" title="下载原图">⬇ 下载</button>' +
          '<button type="button" class="dn-lightbox-btn dn-lightbox-close" id="dn-lightbox-close" title="关闭预览 (Esc)">✕ 关闭</button>' +
        '</div>' +
      '</div>' +
      '<div class="dn-lightbox-stage" id="dn-lightbox-stage">' +
        '<img id="dn-lightbox-img" class="dn-lightbox-img" alt="高清预览" />' +
      '</div>' +
      '<div class="dn-lightbox-caption hidden" id="dn-lightbox-caption"></div>';
    document.body.appendChild(lightboxEl);

    lightboxEl.addEventListener('click', function (ev) {
      if (ev.target === lightboxEl || ev.target.id === 'dn-lightbox-stage') {
        closeLightbox();
      }
    });
    lightboxEl.querySelector('#dn-lightbox-close').addEventListener('click', closeLightbox);
    lightboxEl.querySelector('#dn-lightbox-download').addEventListener('click', function () {
      triggerImageDownload(state.lightbox.resolvedUrl, state.lightbox.caption);
    });

    fileInputEl = rootEl.querySelector('#dn-image-file-input');
    fileInputEl.addEventListener('change', function () {
      var selected = fileInputEl.files ? Array.prototype.slice.call(fileInputEl.files) : [];
      fileInputEl.value = '';
      if (!selected.length) {
        state.pendingImageTarget = null;
        return;
      }
      var target = state.pendingImageTarget || captureCurrentInsertTarget();
      state.pendingImageTarget = null;
      insertImageFiles(selected, {
        source: 'picker',
        mode: target.mode || state.editorMode,
        blockId: target.blockId,
        replaceIfEmpty: target.replaceIfEmpty !== false,
        selStart: target.selStart,
        selEnd: target.selEnd
      });
    });

    bindDragResize(rootEl.querySelector('#dn-drag-handle'));

    var sel = rootEl.querySelector('#dn-chapter-select');
    sel.addEventListener('change', function () {
      state.chapterId = sel.value;
      loadChapterNote();
    });

    rootEl.querySelectorAll('[data-dn-editor-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nextMode = btn.getAttribute('data-dn-editor-mode');
        if (nextMode === state.editorMode) return;
        state.editorMode = nextMode;
        closeSlashMenu();
        closeBlockMenu();
        renderCanvas();
      });
    });

    var btnInsertImg = rootEl.querySelector('#dn-insert-image');
    btnInsertImg.addEventListener('mousedown', function () {
      // 在 blur 清空焦点之前先锁定当前块或源码光标位置
      state.pendingImageTarget = captureCurrentInsertTarget();
    });
    btnInsertImg.addEventListener('click', function () {
      openImageFilePicker(state.pendingImageTarget);
    });

    var btnExpand = rootEl.querySelector('#dn-btn-expand');
    btnExpand.addEventListener('click', function () {
      state.expanded = !state.expanded;
      btnExpand.textContent = state.expanded ? '↕ 还原' : '↕ 展开';
      applyDrawerHeight();
    });
    rootEl.querySelector('#dn-btn-close').addEventListener('click', close);
    rootEl.querySelector('#dn-export-one').addEventListener('click', exportCurrentChapter);
    rootEl.querySelector('#dn-export-all').addEventListener('click', exportAllNotes);

    // 面板内任意位置 Ctrl+V 粘贴剪贴板图片（捕获阶段同时兼容块编辑、源码框与非冒泡事件）
    rootEl.addEventListener('paste', handlePasteEvent, true);

    // 拖放本地图片文件进入笔记区（严格区分外部 Files 与内部 ⋮⋮ 块拖拽排序）
    rootEl.addEventListener('dragenter', function (ev) {
      if (!isExternalFileDrag(ev)) return;
      ev.preventDefault();
      state.dragFileDepth++;
      showDropOverlay();
    });
    rootEl.addEventListener('dragover', function (ev) {
      if (!isExternalFileDrag(ev)) return;
      ev.preventDefault();
      if (ev.dataTransfer) {
        try { ev.dataTransfer.dropEffect = 'copy'; } catch (e) {}
      }
      showDropOverlay();
    });
    rootEl.addEventListener('dragleave', function () {
      if (state.dragFileDepth > 0) {
        state.dragFileDepth--;
        if (state.dragFileDepth === 0) hideDropOverlay();
      }
    });
    rootEl.addEventListener('drop', function (ev) {
      if (state.dragBlockId) return;
      var wasFileDrag = isExternalFileDrag(ev);
      var files = (global.DSNoteImages && ev.dataTransfer) ? global.DSNoteImages.extractImageFiles(ev.dataTransfer) : [];
      hideDropOverlay();
      if (!files.length && !wasFileDrag) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (!files.length) {
        notify('仅支持拖入图片文件（PNG / JPG / WebP / GIF）', 'warn');
        return;
      }
      if (state.editorMode === 'source') {
        var srcTa = rootEl.querySelector('#dn-source-textarea');
        insertImageFiles(files, {
          source: 'drop',
          mode: 'source',
          selStart: srcTa ? srcTa.selectionStart : null,
          selEnd: srcTa ? srcTa.selectionEnd : null
        });
      } else {
        var dropBid = findClosestBlockIdFromNode(ev.target) || state.focusedBlockId || state.lastFocusedBlockId;
        insertImageFiles(files, {
          source: 'drop',
          mode: 'blocks',
          blockId: dropBid,
          replaceIfEmpty: true
        });
      }
    });

    // 点击抽屉空白处关闭悬浮菜单
    rootEl.addEventListener('mousedown', function (ev) {
      if (state.blockMenu.open && !ev.target.closest('#dn-block-menu') && !ev.target.closest('[data-blk-menu]')) {
        closeBlockMenu();
      }
      if (state.slash.open && !ev.target.closest('#dn-slash-menu') && !ev.target.closest('[data-blk-plus]') && !ev.target.closest('[data-blk-input]')) {
        closeSlashMenu();
      }
    });

    applyDrawerHeight();
    updateFabGroup();
  }

  function loadChapterNote() {
    refreshChapterSelectorDots();
    var md = getNote(state.chapterId);
    state.blocks = parseMarkdownToBlocks(md);
    state.focusedBlockId = null;
    state.lastFocusedBlockId = null;
    closeSlashMenu();
    closeBlockMenu();
    closeLightbox();
    var saveStatus = rootEl ? rootEl.querySelector('#dn-save-status') : null;
    if (saveStatus) saveStatus.textContent = md.trim() ? '✓ 已载入' : '空白笔记';
    renderCanvas();
    updateFabGroup();
  }

  function setChapter(chapId) {
    if (!chapId) return;
    state.chapterId = String(chapId);
    if (rootEl && state.open) {
      loadChapterNote();
    } else {
      updateFabGroup();
    }
  }

  function open(chapId) {
    ensureDom();
    if (chapId) state.chapterId = String(chapId);
    else if (!state.chapterId) state.chapterId = (typeof localStorage !== 'undefined' && localStorage.getItem('ds_last_chapter')) || '00';
    state.open = true;
    rootEl.classList.remove('hidden');
    applyDrawerHeight();
    loadChapterNote();
    updateFabGroup();
    try { rootEl.focus({ preventScroll: true }); } catch (e) {}
  }

  function close() {
    if (!state.open) return;
    destroyActiveCodeEditor();
    closeLightbox();
    closeSlashMenu();
    closeBlockMenu();
    hideDropOverlay();
    persistFromBlocks();
    state.open = false;
    if (rootEl) rootEl.classList.add('hidden');
    updateFabGroup();
  }

  function toggle(chapId) {
    if (state.open && (!chapId || chapId === state.chapterId)) close();
    else open(chapId);
  }

  function init() {
    if (initialized) return;
    initialized = true;
    state.chapterId = (typeof localStorage !== 'undefined' && localStorage.getItem('ds_last_chapter')) || '00';
    ensureDom();

    if (global.DSGamify && typeof global.DSGamify.subscribe === 'function') {
      global.DSGamify.subscribe(updateFabGroup);
    }

    // 兜底监听 document 粘贴事件：刚点开笔记面板尚未点进具体块时也能直接 Ctrl+V 粘图
    document.addEventListener('paste', handlePasteEvent, false);

    // 拖出窗口或取消拖拽时确保清理蓝色投放遮罩
    window.addEventListener('dragend', hideDropOverlay);

    // 捕获阶段优先拦截灯箱 Esc，确保按 Esc 关闭灯箱时绝不顺带关掉整个笔记面板
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.lightbox.open) {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') {
          ev.stopImmediatePropagation();
        }
        closeLightbox();
      }
    }, true);

    document.addEventListener('keydown', function (ev) {
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && ev.key) {
        var k = ev.key.toLowerCase();
        if (k === 'n') {
          ev.preventDefault();
          toggle();
          return;
        }
        if (k === 'b' && global.DSBookmarksView && typeof global.DSBookmarksView.toggle === 'function') {
          ev.preventDefault();
          global.DSBookmarksView.toggle();
          return;
        }
      }
      if (ev.key === 'Escape' && state.open) {
        if (state.lightbox.open) {
          ev.preventDefault();
          closeLightbox();
          return;
        }
        if (state.slash.open) { closeSlashMenu(); return; }
        if (state.blockMenu.open) { closeBlockMenu(); return; }
        if (!isOtherModalOpen()) {
          ev.preventDefault();
          close();
        }
      }
    });
  }

  global.DSNotesDrawer = {
    init: init,
    open: open,
    close: close,
    toggle: toggle,
    setChapter: setChapter,
    isOpen: function () { return state.open; },
    isLightboxOpen: function () { return state.lightbox.open; },
    openLightbox: openLightbox,
    closeLightbox: closeLightbox,
    getChapterId: function () { return state.chapterId; },
    subscribe: subscribe,
    _parseMarkdownToBlocks: parseMarkdownToBlocks,
    _serializeBlocksToMarkdown: serializeBlocksToMarkdown
  };
})(typeof window !== 'undefined' ? window : globalThis);
