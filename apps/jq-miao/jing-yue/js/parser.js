(function (global) {
  'use strict';

  var parsedCache = {};

  function stripExtension(filename) {
    var name = (filename || '未命名书籍').trim();
    return name.replace(/\.(txt|md|markdown|epub|docx|html|htm)$/i, '') || '未命名书籍';
  }

  function detectFormat(filename, mime) {
    var lower = (filename || '').toLowerCase();
    var m = (mime || '').toLowerCase();
    if (lower.endsWith('.epub') || m.indexOf('epub') !== -1) return 'epub';
    if (lower.endsWith('.docx') || m.indexOf('wordprocessingml') !== -1) return 'docx';
    if (lower.endsWith('.html') || lower.endsWith('.htm') || m.indexOf('text/html') !== -1) return 'html';
    if (lower.endsWith('.md') || lower.endsWith('.markdown') || m.indexOf('markdown') !== -1) return 'md';
    return 'txt';
  }

  function decodeBytes(buffer) {
    var u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (u8.length >= 2) {
      if (u8[0] === 0xff && u8[1] === 0xfe) {
        try {
          return new TextDecoder('utf-16le').decode(u8.subarray(2));
        } catch (e) {}
      }
      if (u8[0] === 0xfe && u8[1] === 0xff) {
        try {
          return new TextDecoder('utf-16be').decode(u8.subarray(2));
        } catch (e) {}
      }
    }
    if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
      return new TextDecoder('utf-8').decode(u8.subarray(3));
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(u8);
    } catch (e) {
      try {
        return new TextDecoder('gb18030').decode(u8);
      } catch (e2) {
        return new TextDecoder('utf-8').decode(u8);
      }
    }
  }

  function normalizeText(str) {
    return (str || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  function isTxtChapterHeading(line, prevBlank) {
    if (!line || line.length > 56) return false;
    var trimmed = line.trim();
    if (!trimmed) return false;
    if (/^第[零一二三四五六七八九十百千万〇两0-9]+[章节回卷部篇集]([\s：:·\-—].*)?$/.test(trimmed)) {
      return true;
    }
    if (/^(序章|序言|前言|引言|楔子|引子|尾声|后记|番外|终章)([\s：:·\-—].*)?$/.test(trimmed) && trimmed.length <= 36) {
      return true;
    }
    if (/^(Chapter|CHAPTER|Part|PART|Section|Book|Prologue|Epilogue)\s+[0-9IVXivx]+([\s:.\-—].*)?$/.test(trimmed)) {
      return true;
    }
    if (prevBlank && /^[一二三四五六七八九十百]{1,4}[、.．]\s*\S+/.test(trimmed) && trimmed.length <= 28) {
      return true;
    }
    return false;
  }

  function finalizeChapters(chapters) {
    var totalChars = 0;
    var clean = [];
    for (var i = 0; i < chapters.length; i += 1) {
      var ch = chapters[i];
      var blocks = (ch.blocks || []).filter(function (b) {
        return b.type === 'hr' || (b.text && b.text.trim().length > 0);
      });
      if (blocks.length === 0) continue;
      var count = 0;
      for (var j = 0; j < blocks.length; j += 1) {
        count += (blocks[j].text || '').length;
      }
      totalChars += count;
      clean.push({
        title: (ch.title || ('第 ' + (clean.length + 1) + ' 章')).trim(),
        blocks: blocks,
        charCount: count
      });
    }
    if (clean.length === 0) {
      clean.push({
        title: '正文',
        blocks: [{ type: 'p', text: '（该文件暂无可显示的文本内容）' }],
        charCount: 0
      });
    }
    return { chapters: clean, totalChars: totalChars };
  }

  function sliceLongChapter(chapter, chunkTarget) {
    var blocks = chapter.blocks || [];
    var slices = [];
    var currentBlocks = [];
    var currentChars = 0;
    var partIndex = 1;
    for (var i = 0; i < blocks.length; i += 1) {
      var b = blocks[i];
      var len = (b.text || '').length;
      if (currentBlocks.length > 0 && currentChars + len > chunkTarget) {
        slices.push({
          title: '第 ' + partIndex + ' 节',
          blocks: currentBlocks
        });
        partIndex += 1;
        currentBlocks = [];
        currentChars = 0;
      }
      currentBlocks.push(b);
      currentChars += len;
    }
    if (currentBlocks.length > 0) {
      slices.push({
        title: '第 ' + partIndex + ' 节',
        blocks: currentBlocks
      });
    }
    return slices;
  }

  function parseTxt(text, filename) {
    var normalized = normalizeText(text);
    var lines = normalized.split('\n');
    var rawChapters = [];
    var current = { title: '序言', blocks: [] };
    var foundHeading = false;
    var prevBlank = true;

    for (var i = 0; i < lines.length; i += 1) {
      var trimmed = lines[i].trim();
      if (!trimmed) {
        prevBlank = true;
        continue;
      }
      if (isTxtChapterHeading(trimmed, prevBlank)) {
        if (current.blocks.length > 0) {
          rawChapters.push(current);
        }
        foundHeading = true;
        current = {
          title: trimmed,
          blocks: [{ type: 'heading', level: 2, text: trimmed }]
        };
      } else {
        current.blocks.push({ type: 'p', text: trimmed });
      }
      prevBlank = false;
    }
    if (current.blocks.length > 0) {
      if (!foundHeading) current.title = '正文';
      rawChapters.push(current);
    }

    if (rawChapters.length === 1) {
      var totalLen = 0;
      for (var k = 0; k < rawChapters[0].blocks.length; k += 1) {
        totalLen += (rawChapters[0].blocks[k].text || '').length;
      }
      if (totalLen > 7500) {
        rawChapters = sliceLongChapter(rawChapters[0], 5500);
      }
    }

    var fin = finalizeChapters(rawChapters);
    return {
      title: stripExtension(filename),
      author: '',
      format: 'txt',
      coverBlob: null,
      chapters: fin.chapters,
      totalChars: fin.totalChars
    };
  }

  function parseMarkdown(text, filename) {
    var normalized = normalizeText(text);
    var lines = normalized.split('\n');
    var rawChapters = [];
    var docTitle = stripExtension(filename);
    var current = { title: '正文', blocks: [] };
    var inCode = false;
    var codeLines = [];
    var quoteLines = [];

    function flushQuote() {
      if (quoteLines.length > 0) {
        current.blocks.push({ type: 'quote', text: quoteLines.join('\n') });
        quoteLines = [];
      }
    }

    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      var trimmed = line.trim();

      if (/^```/.test(trimmed)) {
        flushQuote();
        if (inCode) {
          current.blocks.push({ type: 'code', text: codeLines.join('\n') });
          codeLines = [];
          inCode = false;
        } else {
          inCode = true;
          codeLines = [];
        }
        continue;
      }
      if (inCode) {
        codeLines.push(line);
        continue;
      }
      if (!trimmed) {
        flushQuote();
        continue;
      }
      if (/^>\s?/.test(trimmed)) {
        quoteLines.push(trimmed.replace(/^>\s?/, ''));
        continue;
      }
      flushQuote();

      if (/^(\-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        current.blocks.push({ type: 'hr', text: '' });
        continue;
      }

      var hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        var level = hMatch[1].length;
        var headingText = hMatch[2].replace(/\s+#+$/, '').trim();
        if (level === 1 && rawChapters.length === 0 && current.blocks.length === 0) {
          docTitle = headingText;
          current.title = headingText;
          current.blocks.push({ type: 'heading', level: 1, text: headingText });
        } else if (level <= 2) {
          var onlyDocTitle =
            rawChapters.length === 0 &&
            current.blocks.length === 1 &&
            current.blocks[0].type === 'heading' &&
            current.blocks[0].level === 1;
          if (current.blocks.length > 0 && !onlyDocTitle) {
            rawChapters.push(current);
          }
          current = {
            title: headingText,
            blocks: [{ type: 'heading', level: level, text: headingText }]
          };
        } else {
          current.blocks.push({ type: 'heading', level: level, text: headingText });
        }
        continue;
      }

      if (/^([-*+]|\d+\.)\s+/.test(trimmed)) {
        current.blocks.push({
          type: 'list',
          text: trimmed.replace(/^([-*+]|\d+\.)\s+/, '• ')
        });
        continue;
      }

      current.blocks.push({ type: 'p', text: trimmed });
    }
    flushQuote();
    if (inCode && codeLines.length > 0) {
      current.blocks.push({ type: 'code', text: codeLines.join('\n') });
    }
    if (current.blocks.length > 0) {
      rawChapters.push(current);
    }

    var fin = finalizeChapters(rawChapters);
    return {
      title: docTitle,
      author: '',
      format: 'md',
      coverBlob: null,
      chapters: fin.chapters,
      totalChars: fin.totalChars
    };
  }

  /* =========================================================
   * Pure Classic-JS ZIP Reader + EPUB Parser (Zero Dependencies)
   * Uses native DecompressionStream('deflate-raw') in iOS 18 WebKit
   * ========================================================= */

  function readUint16LE(u8, offset) {
    return u8[offset] | (u8[offset + 1] << 8);
  }

  function readUint32LE(u8, offset) {
    return (
      (u8[offset] |
        (u8[offset + 1] << 8) |
        (u8[offset + 2] << 16) |
        (u8[offset + 3] << 24)) >>> 0
    );
  }

  function parseZipIndex(buffer) {
    var u8 = new Uint8Array(buffer);
    var minEocd = Math.max(0, u8.length - 65557);
    var eocdOffset = -1;
    for (var i = u8.length - 22; i >= minEocd; i -= 1) {
      if (
        u8[i] === 0x50 &&
        u8[i + 1] === 0x4b &&
        u8[i + 2] === 0x05 &&
        u8[i + 3] === 0x06
      ) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('无效的 EPUB/ZIP 文件结构');
    }

    var totalEntries = readUint16LE(u8, eocdOffset + 10);
    var cdSize = readUint32LE(u8, eocdOffset + 12);
    var cdOffset = readUint32LE(u8, eocdOffset + 16);
    var entries = {};
    var decoder = new TextDecoder('utf-8');
    var ptr = cdOffset;
    var end = Math.min(u8.length, cdOffset + cdSize);

    for (var n = 0; n < totalEntries && ptr + 46 <= end; n += 1) {
      if (readUint32LE(u8, ptr) !== 0x02014b50) break;
      var method = readUint16LE(u8, ptr + 10);
      var compSize = readUint32LE(u8, ptr + 20);
      var uncompSize = readUint32LE(u8, ptr + 24);
      var nameLen = readUint16LE(u8, ptr + 28);
      var extraLen = readUint16LE(u8, ptr + 30);
      var commentLen = readUint16LE(u8, ptr + 32);
      var localOffset = readUint32LE(u8, ptr + 42);
      var rawName = u8.subarray(ptr + 46, ptr + 46 + nameLen);
      var name = decoder.decode(rawName);
      entries[name] = {
        name: name,
        method: method,
        compSize: compSize,
        uncompSize: uncompSize,
        localOffset: localOffset
      };
      ptr += 46 + nameLen + extraLen + commentLen;
    }

    return { u8: u8, entries: entries };
  }

  async function extractZipEntryBytes(zip, entryName) {
    var entry = zip.entries[entryName];
    if (!entry) {
      var decoded = '';
      try {
        decoded = decodeURIComponent(entryName);
      } catch (e) {
        decoded = entryName;
      }
      entry = zip.entries[decoded];
    }
    if (!entry) {
      var lowerTarget = entryName.toLowerCase();
      var keys = Object.keys(zip.entries);
      for (var i = 0; i < keys.length; i += 1) {
        if (keys[i].toLowerCase() === lowerTarget) {
          entry = zip.entries[keys[i]];
          break;
        }
      }
    }
    if (!entry) return null;

    var u8 = zip.u8;
    var lo = entry.localOffset;
    if (readUint32LE(u8, lo) !== 0x04034b50) {
      throw new Error('EPUB 内部压缩头损坏');
    }
    var localNameLen = readUint16LE(u8, lo + 26);
    var localExtraLen = readUint16LE(u8, lo + 28);
    var dataStart = lo + 30 + localNameLen + localExtraLen;
    var compressed = u8.subarray(dataStart, dataStart + entry.compSize);

    if (entry.method === 0) {
      return compressed.slice();
    }
    if (entry.method === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('当前浏览器内核不支持在线解压 EPUB（需要 iOS 16.4+ WebKit）');
      }
      var ds = new DecompressionStream('deflate-raw');
      var stream = new Blob([compressed]).stream().pipeThrough(ds);
      var outBuf = await new Response(stream).arrayBuffer();
      return new Uint8Array(outBuf);
    }
    throw new Error('暂不支持的 EPUB 压缩方式：' + entry.method);
  }

  function resolveRelativePath(baseDir, href) {
    var cleanHref = (href || '').split('#')[0].split('?')[0];
    try {
      cleanHref = decodeURIComponent(cleanHref);
    } catch (e) {}
    var combined = baseDir ? baseDir + '/' + cleanHref : cleanHref;
    var parts = combined.split('/');
    var stack = [];
    for (var i = 0; i < parts.length; i += 1) {
      var seg = parts[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (stack.length > 0) stack.pop();
      } else {
        stack.push(seg);
      }
    }
    return stack.join('/');
  }

  function findElementsByLocalName(root, localName) {
    var all = root.getElementsByTagName('*');
    var matched = [];
    var target = localName.toLowerCase();
    for (var i = 0; i < all.length; i += 1) {
      var ln = (all[i].localName || all[i].nodeName || '').toLowerCase();
      if (ln === target || ln.endsWith(':' + target)) {
        matched.push(all[i]);
      }
    }
    return matched;
  }

  function extractBlocksFromHtmlDoc(doc) {
    var body = doc.body || doc.documentElement;
    if (!body) return [];

    var removeTags = ['script', 'style', 'noscript', 'svg', 'iframe'];
    for (var r = 0; r < removeTags.length; r += 1) {
      var bad = body.getElementsByTagName(removeTags[r]);
      for (var b = bad.length - 1; b >= 0; b -= 1) {
        if (bad[b].parentNode) bad[b].parentNode.removeChild(bad[b]);
      }
    }

    var blocks = [];

    function pushClean(type, text, level) {
      var cleaned = (text || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      if (!cleaned && type !== 'hr') return;
      blocks.push({ type: type, text: cleaned, level: level || 0 });
    }

    function walk(node) {
      if (!node || node.nodeType !== 1) return;
      var tag = (node.tagName || '').toLowerCase();

      if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        pushClean('heading', node.textContent, parseInt(tag.charAt(1), 10));
        return;
      }
      if (tag === 'hr') {
        pushClean('hr', '', 0);
        return;
      }
      if (tag === 'blockquote') {
        pushClean('quote', node.textContent, 0);
        return;
      }
      if (tag === 'pre') {
        pushClean('code', node.textContent, 0);
        return;
      }
      if (tag === 'p') {
        pushClean('p', node.textContent, 0);
        return;
      }
      if (tag === 'li') {
        pushClean('list', '• ' + (node.textContent || '').trim(), 0);
        return;
      }

      var hasBlockChild = false;
      var children = node.children || [];
      for (var i = 0; i < children.length; i += 1) {
        var ctag = (children[i].tagName || '').toLowerCase();
        if (
          ctag === 'p' || ctag === 'div' || ctag === 'section' || ctag === 'article' ||
          ctag === 'h1' || ctag === 'h2' || ctag === 'h3' || ctag === 'h4' ||
          ctag === 'blockquote' || ctag === 'ul' || ctag === 'ol' || ctag === 'li' ||
          ctag === 'pre' || ctag === 'hr'
        ) {
          hasBlockChild = true;
          break;
        }
      }

      if (hasBlockChild) {
        for (var j = 0; j < children.length; j += 1) {
          walk(children[j]);
        }
      } else if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'body') {
        pushClean('p', node.textContent, 0);
      }
    }

    walk(body);

    if (blocks.length === 0) {
      var fallbackText = normalizeText(body.textContent || '');
      var lines = fallbackText.split('\n');
      for (var k = 0; k < lines.length; k += 1) {
        var t = lines[k].trim();
        if (t) blocks.push({ type: 'p', text: t, level: 0 });
      }
    }
    return blocks;
  }

  async function parseEpub(buffer, filename) {
    var zip = parseZipIndex(buffer);
    var parser = new DOMParser();

    var containerBytes = await extractZipEntryBytes(zip, 'META-INF/container.xml');
    if (!containerBytes) {
      throw new Error('EPUB 缺少 META-INF/container.xml');
    }
    var containerDoc = parser.parseFromString(decodeBytes(containerBytes), 'application/xml');
    var rootfiles = findElementsByLocalName(containerDoc, 'rootfile');
    var opfPath = rootfiles.length > 0 ? rootfiles[0].getAttribute('full-path') : '';
    if (!opfPath) {
      throw new Error('EPUB 未找到 OPF 清单路径');
    }

    var opfBytes = await extractZipEntryBytes(zip, opfPath);
    if (!opfBytes) {
      throw new Error('无法读取 EPUB 清单文件');
    }
    var opfDoc = parser.parseFromString(decodeBytes(opfBytes), 'application/xml');
    var opfDir = opfPath.indexOf('/') !== -1 ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

    var titleNodes = findElementsByLocalName(opfDoc, 'title');
    var creatorNodes = findElementsByLocalName(opfDoc, 'creator');
    var bookTitle = (titleNodes[0] && titleNodes[0].textContent && titleNodes[0].textContent.trim()) || stripExtension(filename);
    var bookAuthor = (creatorNodes[0] && creatorNodes[0].textContent && creatorNodes[0].textContent.trim()) || '';

    var manifest = {};
    var navPath = '';
    var ncxPath = '';
    var coverId = '';

    var metaNodes = findElementsByLocalName(opfDoc, 'meta');
    for (var m = 0; m < metaNodes.length; m += 1) {
      if ((metaNodes[m].getAttribute('name') || '').toLowerCase() === 'cover') {
        coverId = metaNodes[m].getAttribute('content') || '';
        break;
      }
    }

    var itemNodes = findElementsByLocalName(opfDoc, 'item');
    var coverHref = '';
    var coverMime = '';
    for (var i = 0; i < itemNodes.length; i += 1) {
      var id = itemNodes[i].getAttribute('id') || '';
      var href = itemNodes[i].getAttribute('href') || '';
      var mediaType = itemNodes[i].getAttribute('media-type') || '';
      var props = itemNodes[i].getAttribute('properties') || '';
      var fullPath = resolveRelativePath(opfDir, href);
      manifest[id] = {
        id: id,
        href: href,
        fullPath: fullPath,
        mediaType: mediaType,
        properties: props
      };
      if (props.indexOf('nav') !== -1 && !navPath) {
        navPath = fullPath;
      }
      if (mediaType === 'application/x-dtbncx+xml' && !ncxPath) {
        ncxPath = fullPath;
      }
      if (!coverHref && (props.indexOf('cover-image') !== -1 || (coverId && id === coverId))) {
        if (mediaType.indexOf('image/') === 0) {
          coverHref = fullPath;
          coverMime = mediaType;
        }
      }
    }

    var coverBlob = null;
    if (coverHref) {
      try {
        var coverBytes = await extractZipEntryBytes(zip, coverHref);
        if (coverBytes && coverBytes.length > 0) {
          coverBlob = new Blob([coverBytes], { type: coverMime || 'image/jpeg' });
        }
      } catch (e) {
        coverBlob = null;
      }
    }

    var tocMap = {};
    if (navPath) {
      try {
        var navBytes = await extractZipEntryBytes(zip, navPath);
        if (navBytes) {
          var navDir = navPath.indexOf('/') !== -1 ? navPath.slice(0, navPath.lastIndexOf('/')) : '';
          var navDoc = parser.parseFromString(decodeBytes(navBytes), 'text/html');
          var links = navDoc.querySelectorAll('nav a[href]');
          for (var l = 0; l < links.length; l += 1) {
            var target = resolveRelativePath(navDir, links[l].getAttribute('href'));
            var label = (links[l].textContent || '').trim();
            if (target && label && !tocMap[target]) {
              tocMap[target] = label;
            }
          }
        }
      } catch (e) {}
    }

    if (Object.keys(tocMap).length === 0 && ncxPath) {
      try {
        var ncxBytes = await extractZipEntryBytes(zip, ncxPath);
        if (ncxBytes) {
          var ncxDir = ncxPath.indexOf('/') !== -1 ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : '';
          var ncxDoc = parser.parseFromString(decodeBytes(ncxBytes), 'application/xml');
          var navPoints = findElementsByLocalName(ncxDoc, 'navPoint');
          for (var np = 0; np < navPoints.length; np += 1) {
            var textEls = findElementsByLocalName(navPoints[np], 'text');
            var contentEls = findElementsByLocalName(navPoints[np], 'content');
            if (textEls.length > 0 && contentEls.length > 0) {
              var ncxTarget = resolveRelativePath(ncxDir, contentEls[0].getAttribute('src'));
              var ncxLabel = (textEls[0].textContent || '').trim();
              if (ncxTarget && ncxLabel && !tocMap[ncxTarget]) {
                tocMap[ncxTarget] = ncxLabel;
              }
            }
          }
        }
      } catch (e) {}
    }

    var spineRefs = findElementsByLocalName(opfDoc, 'itemref');
    var rawChapters = [];

    for (var s = 0; s < spineRefs.length; s += 1) {
      var idref = spineRefs[s].getAttribute('idref');
      var item = manifest[idref];
      if (!item) continue;
      if (
        item.mediaType.indexOf('html') === -1 &&
        item.mediaType.indexOf('xml') === -1 &&
        !/\.(xhtml|html|htm)$/i.test(item.fullPath)
      ) {
        continue;
      }
      var chBytes = await extractZipEntryBytes(zip, item.fullPath);
      if (!chBytes) continue;
      var htmlDoc = parser.parseFromString(decodeBytes(chBytes), 'text/html');
      var blocks = extractBlocksFromHtmlDoc(htmlDoc);
      if (blocks.length === 0) continue;

      var chTitle = tocMap[item.fullPath] || '';
      if (!chTitle) {
        for (var b = 0; b < blocks.length; b += 1) {
          if (blocks[b].type === 'heading' && blocks[b].text) {
            chTitle = blocks[b].text;
            break;
          }
        }
      }
      if (!chTitle) {
        var docTitleEl = htmlDoc.querySelector('title');
        if (docTitleEl && docTitleEl.textContent && docTitleEl.textContent.trim()) {
          chTitle = docTitleEl.textContent.trim();
        }
      }
      if (!chTitle) {
        chTitle = '第 ' + (rawChapters.length + 1) + ' 章';
      }

      rawChapters.push({
        title: chTitle,
        blocks: blocks
      });
    }

    var fin = finalizeChapters(rawChapters);
    return {
      title: bookTitle,
      author: bookAuthor,
      format: 'epub',
      coverBlob: coverBlob,
      chapters: fin.chapters,
      totalChars: fin.totalChars
    };
  }

  function splitBlocksIntoChapters(blocks, defaultTitle) {
    var rawChapters = [];
    var current = { title: defaultTitle || '正文', blocks: [] };
    var docHeadingTitle = '';

    for (var i = 0; i < blocks.length; i += 1) {
      var b = blocks[i];
      if (b.type === 'heading' && b.level > 0 && b.level <= 2 && b.text) {
        if (b.level === 1 && rawChapters.length === 0 && current.blocks.length === 0) {
          docHeadingTitle = b.text;
          current.title = b.text;
          current.blocks.push(b);
          continue;
        }
        var onlyDocTitle =
          rawChapters.length === 0 &&
          current.blocks.length === 1 &&
          current.blocks[0].type === 'heading' &&
          current.blocks[0].level === 1;
        if (current.blocks.length > 0 && !onlyDocTitle) {
          rawChapters.push(current);
        }
        current = {
          title: b.text,
          blocks: [b]
        };
      } else {
        current.blocks.push(b);
      }
    }
    if (current.blocks.length > 0) {
      rawChapters.push(current);
    }

    if (rawChapters.length === 1) {
      var totalLen = 0;
      for (var k = 0; k < rawChapters[0].blocks.length; k += 1) {
        totalLen += (rawChapters[0].blocks[k].text || '').length;
      }
      if (totalLen > 7500) {
        rawChapters = sliceLongChapter(rawChapters[0], 5500);
      }
    }

    var fin = finalizeChapters(rawChapters);
    return {
      docHeadingTitle: docHeadingTitle,
      chapters: fin.chapters,
      totalChars: fin.totalChars
    };
  }

  function parseHtml(text, filename) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(normalizeText(text), 'text/html');
    var titleEl = doc.querySelector('title');
    var metaAuthor = doc.querySelector('meta[name="author"]');
    var blocks = extractBlocksFromHtmlDoc(doc);
    var split = splitBlocksIntoChapters(blocks, '正文');

    var pageTitle = (titleEl && titleEl.textContent && titleEl.textContent.trim()) || '';
    var title = split.docHeadingTitle || pageTitle || stripExtension(filename);
    var author = (metaAuthor && metaAuthor.getAttribute('content') && metaAuthor.getAttribute('content').trim()) || '';

    return {
      title: title,
      author: author,
      format: 'html',
      coverBlob: null,
      chapters: split.chapters,
      totalChars: split.totalChars
    };
  }

  function extractWordParagraphText(pNode) {
    var out = '';
    var all = pNode.getElementsByTagName('*');
    for (var i = 0; i < all.length; i += 1) {
      var ln = (all[i].localName || all[i].nodeName || '').toLowerCase();
      if (ln === 't' || ln.endsWith(':t')) {
        out += all[i].textContent || '';
      } else if (ln === 'tab' || ln.endsWith(':tab')) {
        out += ' ';
      } else if (ln === 'br' || ln.endsWith(':br') || ln === 'cr' || ln.endsWith(':cr')) {
        out += '\n';
      }
    }
    return out.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
  }

  function detectDocxHeadingLevel(pNode, styleNameMap) {
    var pPrList = findElementsByLocalName(pNode, 'pPr');
    if (pPrList.length === 0) return { level: 0, isList: false };
    var pPr = pPrList[0];

    var isList = findElementsByLocalName(pPr, 'numPr').length > 0;
    var outlineNodes = findElementsByLocalName(pPr, 'outlineLvl');
    if (outlineNodes.length > 0) {
      var oVal = parseInt(
        outlineNodes[0].getAttribute('w:val') || outlineNodes[0].getAttribute('val') || '',
        10
      );
      if (!isNaN(oVal) && oVal >= 0 && oVal <= 3) {
        return { level: oVal + 1, isList: isList };
      }
    }

    var pStyleNodes = findElementsByLocalName(pPr, 'pStyle');
    if (pStyleNodes.length > 0) {
      var styleId = (
        pStyleNodes[0].getAttribute('w:val') ||
        pStyleNodes[0].getAttribute('val') ||
        ''
      ).trim();
      var styleName = (styleNameMap[styleId] || styleId || '').toLowerCase();
      if (styleName === 'title' || styleName === '标题') {
        return { level: 1, isList: false };
      }
      var m = styleName.match(/(?:heading|标题)\s*([1-4])/i);
      if (m) {
        return { level: parseInt(m[1], 10), isList: false };
      }
      if (/^[1-4]$/.test(styleId)) {
        return { level: parseInt(styleId, 10), isList: false };
      }
    }

    return { level: 0, isList: isList };
  }

  async function parseDocx(buffer, filename) {
    var zip = parseZipIndex(buffer);
    var parser = new DOMParser();

    var docBytes = await extractZipEntryBytes(zip, 'word/document.xml');
    if (!docBytes) {
      throw new Error('无效的 DOCX 文件（缺少 word/document.xml）');
    }

    var metaTitle = '';
    var metaAuthor = '';
    try {
      var coreBytes = await extractZipEntryBytes(zip, 'docProps/core.xml');
      if (coreBytes) {
        var coreDoc = parser.parseFromString(decodeBytes(coreBytes), 'application/xml');
        var tNodes = findElementsByLocalName(coreDoc, 'title');
        var cNodes = findElementsByLocalName(coreDoc, 'creator');
        if (tNodes[0] && tNodes[0].textContent) metaTitle = tNodes[0].textContent.trim();
        if (cNodes[0] && cNodes[0].textContent) metaAuthor = cNodes[0].textContent.trim();
      }
    } catch (e) {}

    var styleNameMap = {};
    try {
      var stylesBytes = await extractZipEntryBytes(zip, 'word/styles.xml');
      if (stylesBytes) {
        var stylesDoc = parser.parseFromString(decodeBytes(stylesBytes), 'application/xml');
        var styleNodes = findElementsByLocalName(stylesDoc, 'style');
        for (var s = 0; s < styleNodes.length; s += 1) {
          var sId = styleNodes[s].getAttribute('w:styleId') || styleNodes[s].getAttribute('styleId') || '';
          var nameNodes = findElementsByLocalName(styleNodes[s], 'name');
          var sName = nameNodes[0]
            ? (nameNodes[0].getAttribute('w:val') || nameNodes[0].getAttribute('val') || '')
            : '';
          if (sId && sName) styleNameMap[sId] = sName;
        }
      }
    } catch (e) {}

    var wordDoc = parser.parseFromString(decodeBytes(docBytes), 'application/xml');
    var bodyNodes = findElementsByLocalName(wordDoc, 'body');
    var body = bodyNodes[0] || wordDoc.documentElement;
    var blocks = [];

    var children = body ? body.children : [];
    for (var i = 0; i < children.length; i += 1) {
      var child = children[i];
      var ln = (child.localName || child.nodeName || '').toLowerCase();
      if (ln === 'p' || ln.endsWith(':p')) {
        var text = extractWordParagraphText(child);
        if (!text) continue;
        var info = detectDocxHeadingLevel(child, styleNameMap);
        if (info.level > 0) {
          blocks.push({ type: 'heading', level: info.level, text: text });
        } else if (info.isList) {
          blocks.push({ type: 'list', level: 0, text: '• ' + text });
        } else {
          blocks.push({ type: 'p', level: 0, text: text });
        }
      } else if (ln === 'tbl' || ln.endsWith(':tbl')) {
        var rows = findElementsByLocalName(child, 'tr');
        for (var r = 0; r < rows.length; r += 1) {
          var cells = findElementsByLocalName(rows[r], 'tc');
          var cellTexts = [];
          for (var c = 0; c < cells.length; c += 1) {
            var ps = findElementsByLocalName(cells[c], 'p');
            var parts = [];
            for (var p = 0; p < ps.length; p += 1) {
              var pt = extractWordParagraphText(ps[p]);
              if (pt) parts.push(pt);
            }
            if (parts.length > 0) cellTexts.push(parts.join(' '));
          }
          if (cellTexts.length > 0) {
            blocks.push({ type: 'quote', level: 0, text: cellTexts.join(' · ') });
          }
        }
      }
    }

    var split = splitBlocksIntoChapters(blocks, '正文');
    return {
      title: metaTitle || split.docHeadingTitle || stripExtension(filename),
      author: metaAuthor,
      format: 'docx',
      coverBlob: null,
      chapters: split.chapters,
      totalChars: split.totalChars
    };
  }

  async function fetchArrayBuffer(url) {
    var resp = await fetch(url);
    if (!resp.ok) {
      throw new Error('读取文件数据失败（状态码 ' + resp.status + '）');
    }
    return resp.arrayBuffer();
  }

  async function parsePickedFile(fileObj) {
    var name = (fileObj && fileObj.name) || '未命名.txt';
    var format = detectFormat(name, fileObj && fileObj.mime);
    var url = (fileObj && (fileObj.url || fileObj.blobURL || fileObj.dataUrl)) || '';

    if (format === 'epub') {
      if (!url) {
        throw new Error('无法访问 EPUB 二进制内容，请重新选择文件。');
      }
      var epubBuf = await fetchArrayBuffer(url);
      return parseEpub(epubBuf, name);
    }

    if (format === 'docx') {
      if (!url) {
        throw new Error('无法访问 DOCX 二进制内容，请重新选择文件。');
      }
      var docxBuf = await fetchArrayBuffer(url);
      return parseDocx(docxBuf, name);
    }

    var text = '';
    if (url) {
      try {
        var buf = await fetchArrayBuffer(url);
        text = decodeBytes(buf);
      } catch (e) {
        text = (fileObj && fileObj.text) || '';
      }
    } else {
      text = (fileObj && fileObj.text) || '';
    }

    if (!text && fileObj && fileObj.text) {
      text = fileObj.text;
    }

    if (format === 'html') {
      return parseHtml(text, name);
    }
    if (format === 'md') {
      return parseMarkdown(text, name);
    }
    return parseTxt(text, name);
  }

  async function loadBookContent(book) {
    if (!book) throw new Error('未指定书籍');
    if (parsedCache[book.id]) {
      return parsedCache[book.id];
    }
    if (book.format === 'builtin' && book.sampleKey && global.JingYueSamples) {
      var sample = global.JingYueSamples.get(book.sampleKey);
      if (sample) {
        parsedCache[book.id] = sample;
        return sample;
      }
    }
    if (!book.fileMediaId) {
      throw new Error('该书籍缺少源文件记录，请尝试重新导入。');
    }
    var meta = await global.JingYueStore.getMediaMeta(book.fileMediaId);
    if (!meta) {
      throw new Error('未找到本地书籍文件，可能已被删除。');
    }
    var url = meta.url || meta.blobURL || meta.dataUrl || '';
    var parsed = await parsePickedFile({
      name: book.title + '.' + (book.format || 'txt'),
      mime: meta.mime || '',
      url: url,
      text: meta.text || ''
    });
    parsedCache[book.id] = parsed;
    return parsed;
  }

  function cacheBookContent(bookId, parsed) {
    if (bookId && parsed) {
      parsedCache[bookId] = parsed;
    }
  }

  function evictBookContent(bookId) {
    if (bookId && parsedCache[bookId]) {
      delete parsedCache[bookId];
    }
  }

  global.JingYueParser = {
    detectFormat: detectFormat,
    decodeBytes: decodeBytes,
    parseTxt: parseTxt,
    parseMarkdown: parseMarkdown,
    parseHtml: parseHtml,
    parseDocx: parseDocx,
    parseEpub: parseEpub,
    parsePickedFile: parsePickedFile,
    loadBookContent: loadBookContent,
    cacheBookContent: cacheBookContent,
    evictBookContent: evictBookContent
  };
})(window);
