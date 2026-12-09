/* ==========================================================================
   js/note_images.js — Notion 笔记离线图片智能压缩与 IndexedDB 持久化引擎
   暴露全局接口：window.DSNoteImages
   特点：
   1. Canvas 等比限宽压缩（最大宽 1400px，大图 WebP/JPEG 0.86，GIF 保留动图）
   2. IndexedDB 持久化存储（ds_academy_images_v1），短引用 note-img://img_<ts>_<rand>
      彻底避免撑爆 localStorage 5MB 配额，源码模式清爽无超长 Base64 刷屏
   3. 极端环境下 IndexedDB 不可用时，自动降级为压缩后的 data: URL 内联兜底
   4. 导出 .md 时通过 resolveMarkdownForExport() 自动还原为内嵌 data:image/...;base64,...
   ========================================================================== */
(function (global) {
  'use strict';

  var DB_NAME = 'ds_academy_images_v1';
  var DB_VERSION = 1;
  var STORE_NAME = 'images';
  var REF_PREFIX = 'note-img://';
  var MAX_WIDTH = 1400;
  var COMPRESS_QUALITY = 0.86;
  var MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB 上限保护
  var SMALL_KEEP_BYTES = 240 * 1024;     // 240 KB 以下且不超宽的标准图直接保留清晰度
  var MEM_CACHE_LIMIT = 120;

  var REF_EXACT_RE = /^note-img:\/\/([A-Za-z0-9_.-]+)$/;
  var REF_GLOBAL_RE = /note-img:\/\/([A-Za-z0-9_.-]+)/g;
  var IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i;

  var dbPromise = null;
  var memCache = new Map();
  var pendingLoads = new Map();
  var webpSupportCache = null;
  var seqCounter = 0;

  /* ------------------------------------------------------------------------
     基础工具与 LRU 内存缓存
     ------------------------------------------------------------------------ */
  function generateImageId() {
    seqCounter = (seqCounter + 1) % 46656;
    var ts = Date.now();
    var rand = Math.random().toString(36).slice(2, 6);
    var seq = seqCounter.toString(36);
    return 'img_' + ts + '_' + rand + seq;
  }

  function isNoteImageRef(src) {
    return typeof src === 'string' && src.indexOf(REF_PREFIX) === 0 && REF_EXACT_RE.test(src.trim());
  }

  function extractId(idOrRef) {
    if (typeof idOrRef !== 'string') return '';
    var trimmed = idOrRef.trim();
    var m = trimmed.match(REF_EXACT_RE);
    if (m) return m[1];
    if (/^[A-Za-z0-9_.-]+$/.test(trimmed)) return trimmed;
    return '';
  }

  function inferMimeFromName(name) {
    var s = String(name || '').toLowerCase();
    if (/\.png$/.test(s)) return 'image/png';
    if (/\.jpe?g$/.test(s)) return 'image/jpeg';
    if (/\.webp$/.test(s)) return 'image/webp';
    if (/\.gif$/.test(s)) return 'image/gif';
    if (/\.svg$/.test(s)) return 'image/svg+xml';
    if (/\.bmp$/.test(s)) return 'image/bmp';
    if (/\.avif$/.test(s)) return 'image/avif';
    if (/\.ico$/.test(s)) return 'image/x-icon';
    return '';
  }

  function isImageFile(file) {
    if (!file || typeof file !== 'object') return false;
    if (typeof file.type === 'string' && /^image\//i.test(file.type)) return true;
    if (typeof file.name === 'string' && IMAGE_EXT_RE.test(file.name)) return true;
    return false;
  }

  function hasFileDrag(dataTransfer) {
    if (!dataTransfer || !dataTransfer.types) return false;
    var types = dataTransfer.types;
    if (typeof types.contains === 'function') {
      return types.contains('Files');
    }
    for (var i = 0; i < types.length; i++) {
      if (types[i] === 'Files') return true;
    }
    return false;
  }

  function fileSignature(f) {
    return [f.name || '', f.size || 0, f.type || '', f.lastModified || 0].join('|');
  }

  /**
   * 从 ClipboardEvent.clipboardData / DragEvent.dataTransfer / FileList 中提取图片文件数组
   * 自动去重 items 与 files 重叠，同时保留同一批次粘贴的多张截图
   */
  function extractImageFiles(dataTransfer) {
    if (!dataTransfer) return [];

    // 直接传入数组或 FileList
    if (Array.isArray(dataTransfer) || (typeof FileList !== 'undefined' && dataTransfer instanceof FileList)) {
      var direct = [];
      for (var d = 0; d < dataTransfer.length; d++) {
        if (isImageFile(dataTransfer[d])) direct.push(dataTransfer[d]);
      }
      return direct;
    }

    var fromItems = [];
    var items = dataTransfer.items;
    if (items && items.length) {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it || it.kind !== 'file') continue;
        var file = null;
        try {
          if (typeof it.getAsFile === 'function') file = it.getAsFile();
        } catch (e) {
          file = null;
        }
        if (file && (isImageFile(file) || (typeof it.type === 'string' && /^image\//i.test(it.type)))) {
          fromItems.push(file);
        }
      }
    }

    var fromFiles = [];
    var files = dataTransfer.files;
    if (files && files.length) {
      for (var j = 0; j < files.length; j++) {
        if (isImageFile(files[j])) fromFiles.push(files[j]);
      }
    }

    if (!fromItems.length) return fromFiles;
    if (fromFiles.length <= fromItems.length) return fromItems;

    // 罕见情况：files 比 items 更多时补全未出现的项
    var seen = Object.create(null);
    for (var k = 0; k < fromItems.length; k++) {
      var sig = fileSignature(fromItems[k]);
      seen[sig] = (seen[sig] || 0) + 1;
    }
    var merged = fromItems.slice();
    for (var m = 0; m < fromFiles.length; m++) {
      var fSig = fileSignature(fromFiles[m]);
      if (seen[fSig] > 0) {
        seen[fSig] -= 1;
      } else {
        merged.push(fromFiles[m]);
      }
    }
    return merged;
  }

  function cacheGet(id) {
    if (!id || !memCache.has(id)) return '';
    var val = memCache.get(id);
    // 刷新 LRU 顺序
    memCache.delete(id);
    memCache.set(id, val);
    return val;
  }

  function cacheSet(id, dataUrl) {
    if (!id || !dataUrl) return;
    if (memCache.has(id)) memCache.delete(id);
    memCache.set(id, dataUrl);
    while (memCache.size > MEM_CACHE_LIMIT) {
      var oldest = memCache.keys().next().value;
      memCache.delete(oldest);
    }
  }

  function cacheDelete(id) {
    if (!id) return;
    memCache.delete(id);
  }

  function estimateDataUrlBytes(dataUrl) {
    if (typeof dataUrl !== 'string') return 0;
    var comma = dataUrl.indexOf(',');
    if (comma === -1) return dataUrl.length;
    var header = dataUrl.slice(0, comma);
    var payload = dataUrl.slice(comma + 1);
    if (/;base64/i.test(header)) {
      var pad = 0;
      if (payload.endsWith('==')) pad = 2;
      else if (payload.endsWith('=')) pad = 1;
      return Math.max(0, Math.floor((payload.length * 3) / 4) - pad);
    }
    return payload.length;
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function supportsWebpEncode() {
    if (webpSupportCache !== null) return webpSupportCache;
    try {
      if (typeof document === 'undefined') {
        webpSupportCache = false;
        return false;
      }
      var c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      var out = c.toDataURL('image/webp', COMPRESS_QUALITY);
      webpSupportCache = typeof out === 'string' && out.indexOf('data:image/webp') === 0;
    } catch (e) {
      webpSupportCache = false;
    }
    return webpSupportCache;
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (typeof FileReader === 'undefined') {
        reject(new Error('当前环境不支持读取图片文件'));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        resolve(typeof reader.result === 'string' ? reader.result : '');
      };
      reader.onerror = function () {
        reject(new Error('读取图片文件失败，请重试'));
      };
      reader.readAsDataURL(file);
    });
  }

  function loadImageFromDataUrl(dataUrl) {
    return new Promise(function (resolve, reject) {
      if (typeof Image === 'undefined') {
        reject(new Error('当前环境不支持图片解码'));
        return;
      }
      var img = new Image();
      img.onload = function () {
        resolve({
          img: img,
          width: img.naturalWidth || img.width || 0,
          height: img.naturalHeight || img.height || 0
        });
      };
      img.onerror = function () {
        reject(new Error('无法解析该图片文件，可能已损坏或格式不受支持'));
      };
      img.src = dataUrl;
    });
  }

  /* ------------------------------------------------------------------------
     Canvas 智能压缩引擎
     ------------------------------------------------------------------------ */
  function compressImageFile(file) {
    if (!isImageFile(file)) {
      return Promise.reject(new Error('不支持的文件类型，请粘贴或选择图片文件（PNG / JPG / WebP / GIF）'));
    }
    if (typeof file.size === 'number' && file.size > MAX_FILE_BYTES) {
      return Promise.reject(new Error('图片体积超过 25MB，请先裁剪或压缩后再插入'));
    }

    var mime = (file.type && /^image\//i.test(file.type))
      ? file.type.toLowerCase()
      : (inferMimeFromName(file.name) || 'image/png');

    return readFileAsDataUrl(file).then(function (origDataUrl) {
      if (!origDataUrl || origDataUrl.indexOf('data:') !== 0) {
        throw new Error('图片读取结果为空，请重试');
      }

      var origBytes = estimateDataUrlBytes(origDataUrl);

      // GIF 保留动图帧，SVG 保留矢量清晰度，均不走 Canvas 栅格重绘
      if (mime === 'image/gif' || mime === 'image/svg+xml') {
        return loadImageFromDataUrl(origDataUrl)
          .then(function (meta) {
            return {
              dataUrl: origDataUrl,
              mime: mime,
              width: meta.width,
              height: meta.height,
              sizeBytes: origBytes
            };
          })
          .catch(function () {
            return {
              dataUrl: origDataUrl,
              mime: mime,
              width: 0,
              height: 0,
              sizeBytes: origBytes
            };
          });
      }

      return loadImageFromDataUrl(origDataUrl).then(function (meta) {
        var origW = meta.width;
        var origH = meta.height;
        if (!origW || !origH) {
          throw new Error('图片尺寸无效，无法插入');
        }

        var scale = origW > MAX_WIDTH ? (MAX_WIDTH / origW) : 1;
        var targetW = Math.max(1, Math.round(origW * scale));
        var targetH = Math.max(1, Math.round(origH * scale));
        var isStandardWebMime = (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp');

        // 小图 / 轻巧 PNG 线条图不超宽时原样保留最高清晰度
        if (scale === 1 && isStandardWebMime && origBytes <= SMALL_KEEP_BYTES) {
          return {
            dataUrl: origDataUrl,
            mime: mime,
            width: origW,
            height: origH,
            sizeBytes: origBytes
          };
        }

        if (typeof document === 'undefined') {
          return {
            dataUrl: origDataUrl,
            mime: mime,
            width: origW,
            height: origH,
            sizeBytes: origBytes
          };
        }

        var canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        var ctx = canvas.getContext('2d');
        if (!ctx) {
          return {
            dataUrl: origDataUrl,
            mime: mime,
            width: origW,
            height: origH,
            sizeBytes: origBytes
          };
        }

        ctx.imageSmoothingEnabled = true;
        try { ctx.imageSmoothingQuality = 'high'; } catch (e) {}

        var outUrl = '';
        var outMime = '';
        var canWebp = supportsWebpEncode();

        // 中小尺寸 PNG（如白板截图、树/图线条图）优先尝试保留无损 PNG，体积过大再转 WebP/JPEG
        if (mime === 'image/png' && targetW <= 960 && targetH <= 960) {
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(meta.img, 0, 0, targetW, targetH);
          var pngCandidate = canvas.toDataURL('image/png');
          if (estimateDataUrlBytes(pngCandidate) <= 340 * 1024) {
            outUrl = pngCandidate;
            outMime = 'image/png';
          }
        }

        if (!outUrl) {
          if (canWebp) {
            ctx.clearRect(0, 0, targetW, targetH);
            ctx.drawImage(meta.img, 0, 0, targetW, targetH);
            outUrl = canvas.toDataURL('image/webp', COMPRESS_QUALITY);
            outMime = 'image/webp';
          } else {
            // 降级为高质量 JPEG：先铺白底避免 PNG 透明区域变黑
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(meta.img, 0, 0, targetW, targetH);
            outUrl = canvas.toDataURL('image/jpeg', COMPRESS_QUALITY);
            outMime = 'image/jpeg';
          }
        }

        var outBytes = estimateDataUrlBytes(outUrl);

        // 未缩放且原格式浏览器可直接展示时，绝不让压缩结果反而比原图更大
        if (scale === 1 && isStandardWebMime && outBytes >= origBytes) {
          return {
            dataUrl: origDataUrl,
            mime: mime,
            width: origW,
            height: origH,
            sizeBytes: origBytes
          };
        }

        return {
          dataUrl: outUrl,
          mime: outMime,
          width: targetW,
          height: targetH,
          sizeBytes: outBytes
        };
      });
    });
  }

  /* ------------------------------------------------------------------------
     IndexedDB 持久化存储层（ds_academy_images_v1）
     ------------------------------------------------------------------------ */
  function openDb() {
    if (dbPromise) return dbPromise;

    if (typeof indexedDB === 'undefined' || !indexedDB) {
      return Promise.reject(new Error('IndexedDB 不可用'));
    }

    dbPromise = new Promise(function (resolve, reject) {
      var req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        dbPromise = null;
        reject(err);
        return;
      }

      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };

      req.onsuccess = function () {
        var db = req.result;
        db.onversionchange = function () {
          try { db.close(); } catch (e) {}
          dbPromise = null;
        };
        db.onclose = function () {
          dbPromise = null;
        };
        resolve(db);
      };

      req.onerror = function () {
        dbPromise = null;
        reject(req.error || new Error('IndexedDB 打开失败'));
      };

      req.onblocked = function () {
        dbPromise = null;
        reject(new Error('IndexedDB 被占用'));
      };
    });

    return dbPromise;
  }

  function idbPut(record) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          store.put(record);
          tx.oncomplete = function () { resolve(record); };
          tx.onerror = function () { reject(tx.error || new Error('IndexedDB 写入失败')); };
          tx.onabort = function () { reject(tx.error || new Error('IndexedDB 写入中止')); };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function idbGet(id) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction(STORE_NAME, 'readonly');
          var store = tx.objectStore(STORE_NAME);
          var req = store.get(id);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { reject(req.error || new Error('IndexedDB 读取失败')); };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function idbDelete(id) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          store.delete(id);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { reject(tx.error || new Error('IndexedDB 删除失败')); };
          tx.onabort = function () { reject(tx.error || new Error('IndexedDB 删除中止')); };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     对外核心 API
     ------------------------------------------------------------------------ */
  function saveFile(file) {
    return compressImageFile(file).then(function (compressed) {
      var id = generateImageId();
      var record = {
        id: id,
        dataUrl: compressed.dataUrl,
        mime: compressed.mime,
        width: compressed.width,
        height: compressed.height,
        sizeBytes: compressed.sizeBytes,
        name: (file && file.name) ? String(file.name) : '',
        createdAt: Date.now()
      };

      return idbPut(record).then(function () {
        cacheSet(id, compressed.dataUrl);
        return {
          id: id,
          refUrl: REF_PREFIX + id,
          dataUrl: compressed.dataUrl,
          mime: compressed.mime,
          width: compressed.width,
          height: compressed.height,
          sizeBytes: compressed.sizeBytes,
          storage: 'indexeddb'
        };
      }).catch(function () {
        // 极端环境 IndexedDB 不可用时，安全降级为压缩后的 data: URL 内联兜底
        cacheSet(id, compressed.dataUrl);
        return {
          id: id,
          refUrl: compressed.dataUrl,
          dataUrl: compressed.dataUrl,
          mime: compressed.mime,
          width: compressed.width,
          height: compressed.height,
          sizeBytes: compressed.sizeBytes,
          storage: 'inline-fallback'
        };
      });
    });
  }

  /**
   * 同步检查内存缓存：已缓存的 note-img:// 立即返回 dataUrl 避免渲染闪烁，未缓存返回 ''
   */
  function getCachedUrl(src) {
    if (!src) return '';
    var s = String(src).trim();
    if (!isNoteImageRef(s)) return s;
    var id = extractId(s);
    return id ? cacheGet(id) : '';
  }

  /**
   * 异步解析图片地址：note-img://<id> -> data:image/...;base64,...（带内存缓存）
   * 非 note-img:// 地址原样返回
   */
  function resolveUrl(src) {
    if (!src) return Promise.resolve('');
    var s = String(src).trim();
    if (!isNoteImageRef(s)) return Promise.resolve(s);

    var id = extractId(s);
    if (!id) return Promise.resolve('');

    var cached = cacheGet(id);
    if (cached) return Promise.resolve(cached);

    if (pendingLoads.has(id)) return pendingLoads.get(id);

    var p = idbGet(id).then(function (record) {
      pendingLoads.delete(id);
      if (record && typeof record.dataUrl === 'string' && record.dataUrl) {
        cacheSet(id, record.dataUrl);
        return record.dataUrl;
      }
      return '';
    }).catch(function () {
      pendingLoads.delete(id);
      return '';
    });

    pendingLoads.set(id, p);
    return p;
  }

  /**
   * 导出 .md 前将文档内所有 note-img://<id> 还原为内嵌 data:image/...;base64,...
   * 并清理仅用于块内宽度记忆的 "w=50|75|100" 标题属性，确保 Typora/VS Code 100% 标准显图
   */
  function resolveMarkdownForExport(md) {
    var text = String(md || '');
    if (!text) return Promise.resolve('');

    var refs = [];
    var seen = Object.create(null);
    REF_GLOBAL_RE.lastIndex = 0;
    var m;
    while ((m = REF_GLOBAL_RE.exec(text)) !== null) {
      var fullRef = m[0];
      if (!seen[fullRef]) {
        seen[fullRef] = true;
        refs.push(fullRef);
      }
    }

    var finalize = function (resolvedMap) {
      var out = text.replace(REF_GLOBAL_RE, function (match) {
        return resolvedMap[match] || match;
      });
      // 去除内部宽度标记，输出最纯净的标准 Markdown ![caption](src)
      out = out.replace(/!\[((?:\\.|[^\]])*)\]\(([^)\s]+)\s+"w=\d+"\)/g, '![$1]($2)');
      return out;
    };

    if (!refs.length) {
      return Promise.resolve(finalize(Object.create(null)));
    }

    return Promise.all(refs.map(function (ref) {
      return resolveUrl(ref).then(function (dataUrl) {
        return { ref: ref, dataUrl: dataUrl };
      });
    })).then(function (pairs) {
      var map = Object.create(null);
      for (var i = 0; i < pairs.length; i++) {
        if (pairs[i].dataUrl) {
          map[pairs[i].ref] = pairs[i].dataUrl;
        }
      }
      return finalize(map);
    });
  }

  function deleteImage(idOrRef) {
    var id = extractId(idOrRef);
    if (!id) return Promise.resolve(false);
    cacheDelete(id);
    pendingLoads.delete(id);
    return idbDelete(id).catch(function () {
      return false;
    });
  }

  global.DSNoteImages = {
    DB_NAME: DB_NAME,
    REF_PREFIX: REF_PREFIX,
    MAX_WIDTH: MAX_WIDTH,
    isImageFile: isImageFile,
    isNoteImageRef: isNoteImageRef,
    extractId: extractId,
    hasFileDrag: hasFileDrag,
    extractImageFiles: extractImageFiles,
    saveFile: saveFile,
    getCachedUrl: getCachedUrl,
    resolveUrl: resolveUrl,
    resolveMarkdownForExport: resolveMarkdownForExport,
    deleteImage: deleteImage,
    formatBytes: formatBytes
  };
})(typeof window !== 'undefined' ? window : globalThis);
