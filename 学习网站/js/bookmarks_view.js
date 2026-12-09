// 《数据结构与算法》全站「⭐ 我的收藏本」弹窗工作台
// 暴露全局对象 window.DSBookmarksView = { open, close, toggle, isOpen, refresh }
(function (global) {
  "use strict";

  var TYPE_META = {
    chapter: { label: "章节精读",   icon: "📖", cls: "dsbm-type-chapter" },
    detail:  { label: "自测与排错", icon: "💡", cls: "dsbm-type-detail" },
    lab:     { label: "挖空实验",   icon: "🧩", cls: "dsbm-type-lab" },
    oj:      { label: "全手搓 OJ",  icon: "🔥", cls: "dsbm-type-oj" }
  };

  var CHAPTER_NAMES = {
    "00": "第0章 C与C++基础",
    "01": "第1章 绪论",
    "02": "第2章 线性表",
    "03": "第3章 线性表的扩展",
    "04": "第4章 树",
    "05": "第5章 图",
    "06": "第6章 查找",
    "07": "第7章 排序",
    "appA": "附录A 异常处理",
    "appB": "附录B 模板",
    "guide": "写代码通关指南",
    "exercises": "课本习题精解",
    "practice": "编程练习",
    "cheatsheet": "速查表"
  };

  var CHAPTER_LIST = ["00", "01", "02", "03", "04", "05", "06", "07", "appA", "appB", "guide", "exercises", "practice", "cheatsheet"];

  var stylesInjected = false;
  function ensureStyles() {
    if (stylesInjected || typeof document === "undefined") return;
    stylesInjected = true;
    var style = document.createElement("style");
    style.id = "ds-bookmarks-view-styles";
    style.textContent = [
      ".dsbm-backdrop{position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,.52);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:20px;opacity:0;pointer-events:none;transition:opacity .2s ease;}",
      ".dsbm-backdrop.open{opacity:1;pointer-events:auto;}",
      ".dsbm-modal{width:min(860px,100%);max-height:min(84vh,760px);display:flex;flex-direction:column;background:var(--bg-card,#ffffff);color:var(--text-main,#1e293b);border:1px solid var(--border,#e2e8f0);border-radius:18px;box-shadow:0 24px 60px rgba(15,23,42,.28);overflow:hidden;transform:translateY(12px) scale(.98);transition:transform .22s cubic-bezier(.22,1,.36,1);}",
      ".dsbm-backdrop.open .dsbm-modal{transform:translateY(0) scale(1);}",
      ".dsbm-header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px 20px;border-bottom:1px solid var(--border,#e2e8f0);background:var(--bg-card,#ffffff);}",
      ".dsbm-title-wrap{display:flex;align-items:center;gap:8px;font-size:17px;font-weight:800;letter-spacing:-.01em;}",
      ".dsbm-count{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 8px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(245,158,11,.16);color:#d97706;}",
      "[data-theme='dark'] .dsbm-count{background:rgba(245,158,11,.22);color:#fbbf24;}",
      ".dsbm-search-box{flex:1;min-width:200px;position:relative;}",
      ".dsbm-search-input{width:100%;box-sizing:border-box;padding:8px 12px 8px 34px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-page,#f8fafc);color:var(--text-main,#1e293b);font-size:13.5px;outline:none;transition:border-color .16s,box-shadow .16s;}",
      ".dsbm-search-input:focus{border-color:var(--accent,#2563eb);box-shadow:0 0 0 3px rgba(37,99,235,.15);}",
      ".dsbm-search-icon{position:absolute;left:11px;top:50%;transform:translateY(-50%);font-size:14px;opacity:.6;pointer-events:none;}",
      ".dsbm-icon-btn{display:inline-flex;align-items:center;justify-content:center;height:34px;padding:0 11px;border-radius:9px;border:1px solid var(--border,#cbd5e1);background:var(--bg-card,#ffffff);color:var(--text-muted,#64748b);font-size:13px;font-weight:600;cursor:pointer;transition:all .15s;}",
      ".dsbm-icon-btn:hover{border-color:var(--accent,#2563eb);color:var(--text-main,#1e293b);}",
      ".dsbm-icon-btn.danger:hover{border-color:#ef4444;color:#ef4444;background:rgba(239,68,68,.06);}",
      ".dsbm-filters{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 20px;border-bottom:1px solid var(--border,#e2e8f0);background:var(--bg-page,#f8fafc);}",
      ".dsbm-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}",
      ".dsbm-pill{display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;border:1px solid var(--border,#cbd5e1);background:var(--bg-card,#ffffff);color:var(--text-muted,#64748b);font-size:12.5px;font-weight:600;cursor:pointer;transition:all .15s;}",
      ".dsbm-pill:hover{border-color:var(--accent,#2563eb);color:var(--text-main,#1e293b);}",
      ".dsbm-pill.active{background:var(--accent,#2563eb);border-color:var(--accent,#2563eb);color:#ffffff;}",
      ".dsbm-pill-num{opacity:.8;font-size:11.5px;}",
      ".dsbm-select{padding:6px 10px;border-radius:9px;border:1px solid var(--border,#cbd5e1);background:var(--bg-card,#ffffff);color:var(--text-main,#1e293b);font-size:12.5px;font-weight:600;cursor:pointer;outline:none;}",
      ".dsbm-body{flex:1;overflow-y:auto;padding:16px 20px 22px;display:flex;flex-direction:column;gap:10px;}",
      ".dsbm-card{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 16px;border-radius:13px;border:1px solid var(--border,#e2e8f0);background:var(--bg-card,#ffffff);transition:border-color .16s,box-shadow .16s,transform .16s;}",
      ".dsbm-card:hover{border-color:var(--accent,#2563eb);box-shadow:0 6px 18px rgba(15,23,42,.06);transform:translateY(-1px);}",
      ".dsbm-card-main{min-width:0;flex:1;}",
      ".dsbm-card-meta{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:6px;font-size:12px;}",
      ".dsbm-type-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;}",
      ".dsbm-type-chapter{background:rgba(37,99,235,.12);color:#2563eb;}",
      ".dsbm-type-detail{background:rgba(245,158,11,.15);color:#d97706;}",
      ".dsbm-type-lab{background:rgba(16,185,129,.14);color:#059669;}",
      ".dsbm-type-oj{background:rgba(239,68,68,.13);color:#dc2626;}",
      "[data-theme='dark'] .dsbm-type-chapter{background:rgba(59,130,246,.22);color:#93c5fd;}",
      "[data-theme='dark'] .dsbm-type-detail{background:rgba(245,158,11,.22);color:#fcd34d;}",
      "[data-theme='dark'] .dsbm-type-lab{background:rgba(16,185,129,.22);color:#6ee7b7;}",
      "[data-theme='dark'] .dsbm-type-oj{background:rgba(239,68,68,.24);color:#fca5a5;}",
      ".dsbm-chap-badge{padding:2px 8px;border-radius:6px;background:var(--bg-page,#f1f5f9);color:var(--text-muted,#64748b);font-size:11.5px;font-weight:600;}",
      ".dsbm-time{color:var(--text-muted,#94a3b8);font-size:11.5px;}",
      ".dsbm-card-title{font-size:14.5px;font-weight:700;line-height:1.45;color:var(--text-main,#1e293b);word-break:break-word;}",
      ".dsbm-card-excerpt{margin-top:4px;font-size:12.5px;color:var(--text-muted,#64748b);line-height:1.5;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}",
      ".dsbm-card-actions{display:flex;align-items:center;gap:6px;flex-shrink:0;flex-wrap:wrap;}",
      ".dsbm-btn{display:inline-flex;align-items:center;gap:4px;padding:7px 11px;border-radius:9px;font-size:12.5px;font-weight:600;border:1px solid var(--border,#cbd5e1);background:var(--bg-card,#ffffff);color:var(--text-main,#1e293b);cursor:pointer;transition:all .15s;white-space:nowrap;}",
      ".dsbm-btn:hover{border-color:var(--accent,#2563eb);color:var(--accent,#2563eb);}",
      ".dsbm-btn-primary{background:var(--accent,#2563eb);border-color:var(--accent,#2563eb);color:#ffffff;}",
      ".dsbm-btn-primary:hover{filter:brightness(1.08);color:#ffffff;}",
      ".dsbm-btn-remove{color:var(--text-muted,#64748b);}",
      ".dsbm-btn-remove:hover{border-color:#ef4444;color:#ef4444;background:rgba(239,68,68,.07);}",
      ".dsbm-empty{text-align:center;padding:34px 20px;border:1.5px dashed var(--border,#cbd5e1);border-radius:14px;background:var(--bg-page,#f8fafc);}",
      ".dsbm-empty-icon{font-size:44px;margin-bottom:8px;}",
      ".dsbm-empty-title{font-size:16px;font-weight:700;margin:0 0 8px;}",
      ".dsbm-empty-desc{font-size:13.5px;color:var(--text-muted,#64748b);margin:0 auto 16px;max-width:480px;line-height:1.65;}",
      ".dsbm-guide-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;max-width:640px;margin:0 auto;text-align:left;}",
      ".dsbm-guide-card{padding:11px 12px;border-radius:11px;background:var(--bg-card,#ffffff);border:1px solid var(--border,#e2e8f0);font-size:12.5px;line-height:1.55;color:var(--text-muted,#64748b);}",
      ".dsbm-guide-card strong{display:block;color:var(--text-main,#1e293b);margin-bottom:3px;font-size:13px;}",
      "@media (max-width:720px){.dsbm-card{flex-direction:column;align-items:stretch;}.dsbm-card-actions{justify-content:flex-end;}.dsbm-guide-grid{grid-template-columns:1fr;}}"
    ].join("");
    (document.head || document.documentElement).appendChild(style);
  }

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getChapterName(cid) {
    if (!cid) return "全书通用";
    if (CHAPTER_NAMES[cid]) return CHAPTER_NAMES[cid];
    if (global.DS_MANIFEST && Array.isArray(global.DS_MANIFEST.chapters)) {
      for (var i = 0; i < global.DS_MANIFEST.chapters.length; i++) {
        if (global.DS_MANIFEST.chapters[i].id === cid) {
          return global.DS_MANIFEST.chapters[i].shortTitle || global.DS_MANIFEST.chapters[i].title || cid;
        }
      }
    }
    return cid;
  }

  function formatTime(ts) {
    if (!ts || typeof ts !== "number" || ts <= 0) return "早期收藏";
    var diff = Date.now() - ts;
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return Math.floor(diff / 60000) + " 分钟前";
    if (diff < 86400000) return Math.floor(diff / 3600000) + " 小时前";
    var d = new Date(ts);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    var hh = String(d.getHours()).padStart(2, "0");
    var mm = String(d.getMinutes()).padStart(2, "0");
    return y + "-" + m + "-" + day + " " + hh + ":" + mm;
  }

  function getAllBookmarks() {
    var g = global.DSGamify;
    if (g && typeof g.getBookmarks === "function") {
      return g.getBookmarks();
    }
    if (g && typeof g.getState === "function") {
      var st = g.getState();
      return Array.isArray(st.bookmarks) ? st.bookmarks : [];
    }
    return [];
  }

  var state = {
    open: false,
    typeFilter: "all",
    chapterFilter: "all",
    keyword: "",
    confirmClear: false
  };

  var backdropEl = null;
  var subscribed = false;

  function ensureDOM() {
    if (typeof document === "undefined") return null;
    ensureStyles();
    if (backdropEl && document.body.contains(backdropEl)) return backdropEl;

    backdropEl = document.createElement("div");
    backdropEl.id = "ds-bookmarks-backdrop";
    backdropEl.className = "dsbm-backdrop";
    backdropEl.setAttribute("role", "dialog");
    backdropEl.setAttribute("aria-modal", "true");
    backdropEl.setAttribute("aria-label", "我的收藏本");
    backdropEl.innerHTML =
      '<div class="dsbm-modal">' +
        '<div class="dsbm-header">' +
          '<div class="dsbm-title-wrap"><span>⭐ 我的收藏本</span><span class="dsbm-count" data-dsbm-count>0</span></div>' +
          '<div class="dsbm-search-box">' +
            '<span class="dsbm-search-icon">🔍</span>' +
            '<input type="search" class="dsbm-search-input" data-dsbm-search placeholder="搜索收藏标题、章节或关键词..." />' +
          '</div>' +
          '<button type="button" class="dsbm-icon-btn danger" data-dsbm-clear style="display:none;">清空</button>' +
          '<button type="button" class="dsbm-icon-btn" data-dsbm-close title="关闭 (Esc)">✕</button>' +
        '</div>' +
        '<div class="dsbm-filters">' +
          '<div class="dsbm-pills" data-dsbm-pills></div>' +
          '<select class="dsbm-select" data-dsbm-chapter aria-label="按章节筛选"></select>' +
        '</div>' +
        '<div class="dsbm-body" data-dsbm-body></div>' +
      '</div>';

    document.body.appendChild(backdropEl);

    // 点击遮罩关闭
    backdropEl.addEventListener("click", function (e) {
      if (e.target === backdropEl) close();
    });

    // 关闭按钮
    var closeBtn = backdropEl.querySelector("[data-dsbm-close]");
    if (closeBtn) closeBtn.addEventListener("click", close);

    // 搜索框实时过滤（不重建 header，保证输入焦距不丢失）
    var searchInput = backdropEl.querySelector("[data-dsbm-search]");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        state.keyword = this.value || "";
        state.confirmClear = false;
        renderContent();
      });
    }

    // 章节下拉筛选
    var chapSelect = backdropEl.querySelector("[data-dsbm-chapter]");
    if (chapSelect) {
      chapSelect.addEventListener("change", function () {
        state.chapterFilter = this.value || "all";
        state.confirmClear = false;
        renderContent();
      });
    }

    // 清空按钮（二次确认防误点）
    var clearBtn = backdropEl.querySelector("[data-dsbm-clear]");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (!state.confirmClear) {
          state.confirmClear = true;
          clearBtn.textContent = "确认清空？";
          return;
        }
        state.confirmClear = false;
        if (global.DSGamify && typeof global.DSGamify.clearBookmarks === "function") {
          global.DSGamify.clearBookmarks();
        }
        renderContent();
      });
    }

    // 事件委托：筛选胶囊 & 列表卡片按钮
    backdropEl.addEventListener("click", function (e) {
      var pill = e.target.closest("[data-dsbm-type]");
      if (pill) {
        state.typeFilter = pill.getAttribute("data-dsbm-type") || "all";
        state.confirmClear = false;
        renderContent();
        return;
      }

      var resetBtn = e.target.closest("[data-dsbm-reset]");
      if (resetBtn) {
        state.typeFilter = "all";
        state.chapterFilter = "all";
        state.keyword = "";
        var si = backdropEl.querySelector("[data-dsbm-search]");
        if (si) si.value = "";
        renderContent();
        return;
      }

      var jumpBtn = e.target.closest("[data-dsbm-jump]");
      if (jumpBtn) {
        var jid = jumpBtn.getAttribute("data-dsbm-jump");
        var list = getAllBookmarks();
        var target = null;
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === jid) { target = list[i]; break; }
        }
        if (target) {
          close();
          jumpToItem(target);
        }
        return;
      }

      var noteBtn = e.target.closest("[data-dsbm-note]");
      if (noteBtn) {
        var chap = noteBtn.getAttribute("data-dsbm-note") || "00";
        close();
        if (global.DSNotesDrawer && typeof global.DSNotesDrawer.open === "function") {
          global.DSNotesDrawer.open(chap);
        } else if (global.DSGamify && typeof global.DSGamify.toast === "function") {
          global.DSGamify.toast("笔记模块尚未加载", "warn");
        }
        return;
      }

      var rmBtn = e.target.closest("[data-dsbm-remove]");
      if (rmBtn) {
        var rid = rmBtn.getAttribute("data-dsbm-remove");
        if (global.DSGamify && typeof global.DSGamify.removeBookmark === "function") {
          global.DSGamify.removeBookmark(rid);
        } else if (global.DSGamify && typeof global.DSGamify.toggleBookmark === "function") {
          global.DSGamify.toggleBookmark(rid);
        }
        renderContent();
      }
    });

    // Esc 关闭
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && state.open) {
          e.preventDefault();
          close();
        }
      });
    }

    if (!subscribed && global.DSGamify && typeof global.DSGamify.subscribe === "function") {
      subscribed = true;
      global.DSGamify.subscribe(function () {
        if (state.open) renderContent();
      });
    }

    return backdropEl;
  }

  function jumpToItem(item) {
    if (global.DSApp && typeof global.DSApp.jumpToBookmark === "function") {
      global.DSApp.jumpToBookmark(item);
      return;
    }
    // 兜底路由跳转
    if (typeof location === "undefined") return;
    if (item.type === "chapter" && item.chapterId) {
      location.hash = "#reader/" + item.chapterId;
    } else if (item.type === "lab" && item.slug) {
      location.hash = "#lab/" + item.slug;
    } else if (item.type === "oj" && item.slug) {
      location.hash = "#lab/oj/" + item.slug;
    } else if (item.chapterId) {
      location.hash = "#reader/" + item.chapterId;
    }
  }

  function renderContent() {
    if (!backdropEl) return;
    var all = getAllBookmarks();

    // 更新标题总数与清空按钮
    var countEl = backdropEl.querySelector("[data-dsbm-count]");
    if (countEl) countEl.textContent = String(all.length);
    var clearBtn = backdropEl.querySelector("[data-dsbm-clear]");
    if (clearBtn) {
      clearBtn.style.display = all.length > 0 ? "" : "none";
      if (!state.confirmClear) clearBtn.textContent = "清空";
    }

    // 统计各类型数量
    var counts = { all: all.length, chapter: 0, detail: 0, lab: 0, oj: 0 };
    for (var i = 0; i < all.length; i++) {
      var t = all[i].type || "detail";
      if (counts[t] !== undefined) counts[t]++;
    }

    // 渲染类型胶囊
    var pillsEl = backdropEl.querySelector("[data-dsbm-pills]");
    if (pillsEl) {
      var pillDefs = [
        { id: "all",     label: "全部" },
        { id: "chapter", label: "📖 章节精读" },
        { id: "detail",  label: "💡 自测与排错" },
        { id: "lab",     label: "🧩 挖空实验" },
        { id: "oj",      label: "🔥 全手搓 OJ" }
      ];
      pillsEl.innerHTML = pillDefs.map(function (p) {
        return '<button type="button" class="dsbm-pill ' + (state.typeFilter === p.id ? "active" : "") + '" data-dsbm-type="' + p.id + '">' +
          '<span>' + p.label + '</span>' +
          '<span class="dsbm-pill-num">' + counts[p.id] + '</span>' +
        '</button>';
      }).join("");
    }

    // 渲染章节下拉框
    var chapEl = backdropEl.querySelector("[data-dsbm-chapter]");
    if (chapEl) {
      var chapOpts = '<option value="all">全部章节</option>' +
        CHAPTER_LIST.map(function (cid) {
          return '<option value="' + cid + '"' + (state.chapterFilter === cid ? " selected" : "") + '>' +
            escHtml(getChapterName(cid)) + '</option>';
        }).join("");
      chapEl.innerHTML = chapOpts;
    }

    // 过滤收藏列表
    var kw = state.keyword.trim().toLowerCase();
    var filtered = all.filter(function (item) {
      if (state.typeFilter !== "all" && item.type !== state.typeFilter) return false;
      if (state.chapterFilter !== "all" && item.chapterId !== state.chapterFilter) return false;
      if (kw) {
        var hay = (
          (item.title || "") + " " +
          (item.excerpt || "") + " " +
          (item.chapterId || "") + " " +
          getChapterName(item.chapterId) + " " +
          (item.id || "")
        ).toLowerCase();
        if (hay.indexOf(kw) === -1) return false;
      }
      return true;
    });

    var bodyEl = backdropEl.querySelector("[data-dsbm-body]");
    if (!bodyEl) return;

    if (all.length === 0) {
      bodyEl.innerHTML =
        '<div class="dsbm-empty">' +
          '<div class="dsbm-empty-icon">⭐</div>' +
          '<h3 class="dsbm-empty-title">你的收藏本还是空的</h3>' +
          '<p class="dsbm-empty-desc">学习过程中遇到高频考点、易错 Bug 诊所或想二刷的编程题，随时点亮 ⭐ 即可一键收入这里集中复盘！</p>' +
          '<div class="dsbm-guide-grid">' +
            '<div class="dsbm-guide-card"><strong>📖 精读页标题旁</strong>点击章节顶栏的 <code>⭐ 收藏</code>，快速定位重点章节。</div>' +
            '<div class="dsbm-guide-card"><strong>💡 自测题 / Bug 诊所底部</strong>展开任意折叠解析后点 <code>⭐ 收藏</code>，下次点击直达并自动展开！</div>' +
            '<div class="dsbm-guide-card"><strong>💻 挖空实验 / 全手搓 OJ 顶栏</strong>在代码实战场点击 <code>⭐ 收藏</code>，建立你的专属刷题清单。</div>' +
          '</div>' +
        '</div>';
      return;
    }

    if (filtered.length === 0) {
      bodyEl.innerHTML =
        '<div class="dsbm-empty">' +
          '<div class="dsbm-empty-icon">🔎</div>' +
          '<h3 class="dsbm-empty-title">当前筛选条件下没有匹配的收藏</h3>' +
          '<p class="dsbm-empty-desc">试试更换关键词、类型标签或章节范围～</p>' +
          '<button type="button" class="dsbm-btn dsbm-btn-primary" data-dsbm-reset>重置全部筛选</button>' +
        '</div>';
      return;
    }

    bodyEl.innerHTML = filtered.map(function (item) {
      var tm = TYPE_META[item.type] || TYPE_META.detail;
      var chapLabel = getChapterName(item.chapterId);
      var noteChap = item.chapterId || "00";
      return '<div class="dsbm-card" data-dsbm-card="' + escHtml(item.id) + '">' +
        '<div class="dsbm-card-main">' +
          '<div class="dsbm-card-meta">' +
            '<span class="dsbm-type-badge ' + tm.cls + '">' + tm.icon + ' ' + tm.label + '</span>' +
            '<span class="dsbm-chap-badge">' + escHtml(chapLabel) + '</span>' +
            '<span class="dsbm-time">🕒 ' + escHtml(formatTime(item.addedAt)) + '</span>' +
          '</div>' +
          '<div class="dsbm-card-title">' + escHtml(item.title || item.id) + '</div>' +
          (item.excerpt ? '<div class="dsbm-card-excerpt">' + escHtml(item.excerpt) + '</div>' : '') +
        '</div>' +
        '<div class="dsbm-card-actions">' +
          '<button type="button" class="dsbm-btn dsbm-btn-primary" data-dsbm-jump="' + escHtml(item.id) + '">🚀 立即跳转</button>' +
          '<button type="button" class="dsbm-btn" data-dsbm-note="' + escHtml(noteChap) + '">📝 记笔记</button>' +
          '<button type="button" class="dsbm-btn dsbm-btn-remove" data-dsbm-remove="' + escHtml(item.id) + '">✕ 取消收藏</button>' +
        '</div>' +
      '</div>';
    }).join("");
  }

  function open(opts) {
    if (typeof document === "undefined") return;
    ensureDOM();
    if (opts && typeof opts === "object") {
      if (opts.type) state.typeFilter = String(opts.type);
      if (opts.chapterId) state.chapterFilter = String(opts.chapterId);
    }
    state.confirmClear = false;
    state.open = true;
    renderContent();
    requestAnimationFrame(function () {
      if (backdropEl) backdropEl.classList.add("open");
    });
  }

  function close() {
    state.open = false;
    state.confirmClear = false;
    if (backdropEl) {
      backdropEl.classList.remove("open");
    }
  }

  function toggle(opts) {
    if (state.open) close();
    else open(opts);
  }

  function isOpen() {
    return !!state.open;
  }

  function refresh() {
    if (backdropEl) renderContent();
  }

  global.DSBookmarksView = {
    open: open,
    close: close,
    toggle: toggle,
    isOpen: isOpen,
    refresh: refresh
  };
})(typeof window !== "undefined" ? window : globalThis);
