import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDirectory, sanitizeFilenameStem } from './config.js';
import { buildCookieHeaderFromOptions, decodeHtmlEntities, httpRequest } from './httpClient.js';
import { convertImageFileToJpg, detectImageExtension } from './imageCompatibility.js';

const VIHENTAI_MIRROR_ORIGIN = 'https://vi-hentai.pro';
const VIHENTAI_DEFAULT_GATE_PASSWORD = '5';
const BASE_PACKER_CHARSET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/';

export function detectMangaSitePlatform(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (
    host === 'vi-hentai.moe' ||
    host.endsWith('.vi-hentai.moe') ||
    host === 'vi-hentai.pro' ||
    host.endsWith('.vi-hentai.pro')
  ) {
    return 'vihentai';
  }
  if (host === 'nhattruyenqq.com' || host.endsWith('.nhattruyenqq.com')) {
    return 'nhattruyenqq';
  }
  if (host === 'hentaivnreal.com' || host.endsWith('.hentaivnreal.com')) {
    return 'hentaivnreal';
  }
  return null;
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function getAttr(attrsStr, name) {
  const regex = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = String(attrsStr || '').match(regex);
  return m ? decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '').trim() : '';
}

function sanitizeFolderName(name, fallback = 'manga') {
  const stem = sanitizeFilenameStem(name);
  return (stem || fallback).slice(0, 100);
}

/**
 * Decode vi-hentai packed JavaScript (`eval(function(h,u,n,t,e,r){...}(...))`) and extract image URLs.
 */
export function unpackViHentaiScript(scriptData) {
  const m = String(scriptData || '').match(/\}\("(.+?)",\s*(\d+),\s*"([^"]+)",\s*(\d+),\s*(\d+),\s*(\d+)\)/);
  if (!m) {
    throw new Error('Không giải mã được danh sách ảnh vi-hentai');
  }

  const h = m[1];
  const n = m[3];
  const t = Number(m[4]);
  const e = Number(m[5]);
  const delimiter = n[e];
  const chars = BASE_PACKER_CHARSET.slice(0, e);

  const baseConvert = (segment) => {
    let acc = 0;
    for (let idx = 0; idx < segment.length; idx += 1) {
      const pos = chars.indexOf(segment[segment.length - 1 - idx]);
      if (pos !== -1) {
        acc += pos * (e ** idx);
      }
    }
    return acc;
  };

  let decoded = '';
  let i = 0;
  while (i < h.length) {
    let segment = '';
    while (i < h.length && h[i] !== delimiter) {
      segment += h[i];
      i += 1;
    }
    i += 1;
    for (let j = 0; j < n.length; j += 1) {
      segment = segment.split(n[j]).join(String(j));
    }
    decoded += String.fromCharCode(baseConvert(segment) - t);
  }

  const urls = [...decoded.matchAll(/"(https?:\\?\/\\?\/[^"]+\.[a-zA-Z0-9]{2,5}(?:\?[^"]*)?)"/g)].map((match) =>
    match[1].replace(/\\\//g, '/')
  );
  return Array.from(new Set(urls));
}

export function parseViHentaiMangaHtml(html, baseUrl) {
  const parsedBase = new URL(baseUrl);
  const pathParts = parsedBase.pathname.split('/').filter(Boolean);
  const mangaSlug = pathParts[1] || '';

  const titleMatch =
    html.match(/<span[^>]*class=["'][^"']*grow[^"']*text-lg[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const rawTitle = titleMatch ? stripTags(titleMatch[1]) : '';
  const pageTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = pageTitleMatch ? stripTags(pageTitleMatch[1]).split(' - Việt Hentai')[0].trim() : '';
  const title = rawTitle || pageTitle || mangaSlug || 'vihentai_manga';

  const ulMatches = [...html.matchAll(/<ul[^>]*class=["'][^"']*overflow-y-auto[^"']*["'][^>]*>([\s\S]*?)<\/ul>/gi)];
  const chapterHrefNeedle = mangaSlug ? `/truyen/${mangaSlug}/` : '/truyen/';
  const chapters = [];
  const seen = new Set();

  for (const ulMatch of ulMatches) {
    const liMatches = [...ulMatch[1].matchAll(/<li\b[\s\S]*?<\/li>/gi)];
    for (const liMatch of liMatches) {
      const liHtml = liMatch[0];
      const hrefMatch = liHtml.match(/<a[^>]+href=["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      let absUrl;
      try {
        absUrl = new URL(decodeHtmlEntities(hrefMatch[1]), parsedBase.origin);
      } catch {
        continue;
      }
      if (!absUrl.pathname.includes(chapterHrefNeedle)) continue;
      const chapParts = absUrl.pathname.split('/').filter(Boolean);
      if (chapParts.length < 3) continue;

      const nameMatch = liHtml.match(/<span[^>]*class=["'][^"']*truncate[^"']*text-ellipsis[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
      const name = (nameMatch ? stripTags(nameMatch[1]) : '') || chapParts[2];
      const canonical = absUrl.toString();
      if (seen.has(canonical)) continue;
      seen.add(canonical);
      chapters.push({ url: canonical, name });
    }
    if (chapters.length > 0) break;
  }

  // Fallback: scan any chapter links directly if UL layout changed
  if (chapters.length === 0 && mangaSlug) {
    for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      let absUrl;
      try {
        absUrl = new URL(decodeHtmlEntities(m[1]), parsedBase.origin);
      } catch {
        continue;
      }
      const parts = absUrl.pathname.split('/').filter(Boolean);
      if (parts[0] === 'truyen' && parts[1] === mangaSlug && parts.length >= 3) {
        const canonical = absUrl.toString();
        if (seen.has(canonical)) continue;
        seen.add(canonical);
        chapters.push({ url: canonical, name: stripTags(m[2]) || parts[2] });
      }
    }
  }

  // vi-hentai lists chapters newest-first; reverse to download chapter 1 -> latest in order
  chapters.reverse();
  return { title, mangaSlug, chapters };
}

export function parseViHentaiChapterHtml(html) {
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = m[1];
    if (body.includes('eval(function(h,u,n,t,e,r)')) {
      const urls = unpackViHentaiScript(body);
      if (urls.length > 0) return urls;
    }
  }

  const contentMatch = html.match(/id=["']chapter-content["'][\s\S]*?<\/div>\s*<\/div>/i);
  if (contentMatch) {
    const imgs = [...contentMatch[0].matchAll(/<img([^>]+)>/gi)]
      .map((m) => getAttr(m[1], 'data-src') || getAttr(m[1], 'src'))
      .filter((u) => u && !u.includes('loading.gif') && !u.includes('/imgs/'));
    if (imgs.length > 0) return Array.from(new Set(imgs));
  }

  return [];
}

export function parseNhatTruyenMangaHtml(html, baseUrl) {
  const parsedBase = new URL(baseUrl);
  const pathParts = parsedBase.pathname.split('/').filter(Boolean);
  const slugMatch = html.match(/gOpts\.comicSlug\s*=\s*['"]([^'"]+)['"]/i);
  const comicSlug = slugMatch ? slugMatch[1].trim() : pathParts[1] || '';

  const titleMatch =
    html.match(/<h1[^>]*class=["'][^"']*title-detail[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = (titleMatch ? stripTags(titleMatch[1]) : '') || comicSlug || 'nhattruyen_manga';

  const chapters = [];
  const seen = new Set();
  const listMatch = html.match(/<ul[^>]*id=["']chapter_list["'][^>]*>([\s\S]*?)<\/ul>/i);
  if (listMatch) {
    for (const m of listMatch[1].matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      let absUrl;
      try {
        absUrl = new URL(decodeHtmlEntities(m[1]), parsedBase.origin);
      } catch {
        continue;
      }
      const parts = absUrl.pathname.split('/').filter(Boolean);
      if (parts[0] === 'truyen-tranh' && parts.length >= 3) {
        const canonical = absUrl.toString();
        if (seen.has(canonical)) continue;
        seen.add(canonical);
        chapters.push({ url: canonical, name: stripTags(m[2]) || parts[2] });
      }
    }
  }
  chapters.reverse();
  return { title, comicSlug, chapters };
}

export function parseNhatTruyenChapterListApi(json, comicSlug, baseUrl) {
  const parsedBase = new URL(baseUrl);
  const list = Array.isArray(json?.data) ? json.data : [];
  const chapters = [];
  const seen = new Set();
  for (let idx = list.length - 1; idx >= 0; idx -= 1) {
    const item = list[idx];
    if (!item) continue;
    const chapterNum = item.chapter_num !== undefined && item.chapter_num !== null ? String(item.chapter_num) : '';
    const chapterPath = chapterNum
      ? `/truyen-tranh/${comicSlug}/chuong-${chapterNum}`
      : item.chapter_slug
        ? `/truyen-tranh/${comicSlug}/${item.chapter_slug}`
        : null;
    if (!chapterPath) continue;
    const canonical = new URL(chapterPath, parsedBase.origin).toString();
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    chapters.push({
      url: canonical,
      name: String(item.chapter_name || `Chapter ${chapterNum || idx + 1}`).trim()
    });
  }
  return chapters;
}

export function parseNhatTruyenChapterHtml(html, baseUrl) {
  const parsedBase = new URL(baseUrl);
  const comicNameMatch = html.match(/gOpts\.comicName\s*=\s*['"]([^'"]*)['"]/i);
  const h1Match = html.match(/<h1[^>]*class=["'][^"']*txt-primary[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i);
  const mangaTitle = (comicNameMatch ? decodeHtmlEntities(comicNameMatch[1]).trim() : '') || '';
  const headerText = h1Match ? stripTags(h1Match[1]) : '';
  const pathParts = parsedBase.pathname.split('/').filter(Boolean);
  const chapterName = headerText.includes('-')
    ? headerText.split('-').slice(1).join('-').trim()
    : pathParts[2] || 'chapter';

  const pages = [];
  const seen = new Set();
  for (const m of html.matchAll(/<div[^>]*class=["'][^"']*page-chapter[^"']*["'][^>]*>[\s\S]*?<img([^>]+)>/gi)) {
    const attrs = m[1];
    const primary = getAttr(attrs, 'data-src') || getAttr(attrs, 'data-original') || getAttr(attrs, 'data-sv1') || getAttr(attrs, 'src');
    const fallback = getAttr(attrs, 'data-sv2');
    if (!primary || primary.includes('loading.gif')) continue;
    let absPrimary;
    let absFallback = '';
    try {
      absPrimary = new URL(primary, parsedBase.origin).toString();
      if (fallback) absFallback = new URL(fallback, parsedBase.origin).toString();
    } catch {
      continue;
    }
    if (seen.has(absPrimary)) continue;
    seen.add(absPrimary);
    pages.push({ url: absPrimary, fallbackUrl: absFallback && absFallback !== absPrimary ? absFallback : '' });
  }

  return { mangaTitle: mangaTitle || pathParts[1] || 'nhattruyen_manga', chapterName, pages };
}

export function parseHentaivnRealMangaHtml(html, baseUrl) {
  const parsedBase = new URL(baseUrl);
  const pathParts = parsedBase.pathname.split('/').filter(Boolean);
  const mangaSlug = pathParts[1] || '';

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const pageTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = pageTitleMatch ? stripTags(pageTitleMatch[1]).split('| Hentaivn')[0].trim() : '';
  const title = (h1Match ? stripTags(h1Match[1]) : '') || pageTitle || mangaSlug || 'hentaivnreal_manga';

  const chapters = [];
  const seen = new Set();
  const chapterHrefNeedle = mangaSlug ? `/truyen/${mangaSlug}/` : '/truyen/';
  const tableMatch = html.match(/<table[^>]*class=["'][^"']*listing[^"']*["'][^>]*>([\s\S]*?)<\/table>/i);
  const scanHtml = tableMatch ? tableMatch[1] : html;

  for (const m of scanHtml.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let absUrl;
    try {
      absUrl = new URL(decodeHtmlEntities(m[1]), parsedBase.origin);
    } catch {
      continue;
    }
    if (!absUrl.pathname.includes(chapterHrefNeedle)) continue;
    const chapParts = absUrl.pathname.split('/').filter(Boolean);
    if (chapParts.length < 3) continue;
    const canonical = absUrl.toString();
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    chapters.push({ url: canonical, name: stripTags(m[2]) || chapParts[2] });
  }

  // hentaivnreal lists chapters newest-first; reverse to download chap 1 -> latest in order
  chapters.reverse();
  return { title, mangaSlug, chapters };
}

export function parseHentaivnRealChapterHtml(html, baseUrl) {
  const parsedBase = new URL(baseUrl);
  const pathParts = parsedBase.pathname.split('/').filter(Boolean);
  const pageTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titleClean = pageTitleMatch ? stripTags(pageTitleMatch[1]).split('| Hentaivn')[0].trim() : '';

  const stripped = String(html || '').replace(/<script[\s\S]*?<\/script>/gi, '');
  const pages = [];
  const seen = new Set();

  for (const m of stripped.matchAll(/<img([^>]+)>/gi)) {
    const attrs = m[1];
    const src = getAttr(attrs, 'data-src') || getAttr(attrs, 'data-original') || getAttr(attrs, 'src');
    if (!src) continue;
    if (
      !src.includes('/manga-images/') &&
      !/(?:^|\s)data-idx\s*=/.test(attrs)
    ) {
      continue;
    }
    if (/logo|avatar|sample-cover|loading\.gif/i.test(src)) continue;

    let absUrl;
    try {
      absUrl = new URL(src, parsedBase.origin).toString();
    } catch {
      continue;
    }
    if (seen.has(absUrl)) continue;
    seen.add(absUrl);
    pages.push({ url: absUrl, fallbackUrl: '' });
  }

  return {
    mangaTitle: pathParts[1] || 'hentaivnreal_manga',
    chapterName: titleClean || pathParts[2] || 'chap-1',
    pages
  };
}

async function fetchViHentaiPage(targetUrl, state, signal) {
  const fetchWithGate = async (urlToFetch) => {
    const headers = state.cookieHeader ? { Cookie: state.cookieHeader } : {};
    let res = await httpRequest(urlToFetch, {
      proxyUrl: state.proxyUrl,
      headers,
      signal
    });

    if (res.setCookies?.length) {
      const pairs = res.setCookies.map((c) => c.split(';')[0]).filter(Boolean);
      if (pairs.length) {
        state.cookieHeader = [state.cookieHeader, ...pairs].filter(Boolean).join('; ');
      }
    }

    // Handle Livewire "enter-secret" password gate if present
    if (res.text && res.text.includes('wire:initial-data') && res.text.includes('enter-secret')) {
      const wireMatch = res.text.match(/wire:initial-data="([^"]+)"/);
      const tokenMatch = res.text.match(/livewire_token\s*=\s*'([^']+)'/);
      if (wireMatch && tokenMatch) {
        const wireData = JSON.parse(decodeHtmlEntities(wireMatch[1]));
        const csrfToken = tokenMatch[1];
        const parsed = new URL(urlToFetch);
        const gateRes = await httpRequest(`${parsed.origin}/livewire/message/enter-secret`, {
          proxyUrl: state.proxyUrl,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-TOKEN': csrfToken,
            'X-Livewire': 'true',
            Accept: 'text/html, application/xhtml+xml',
            Referer: `${parsed.origin}/`,
            ...(state.cookieHeader ? { Cookie: state.cookieHeader } : {})
          },
          body: {
            fingerprint: wireData.fingerprint,
            serverMemo: wireData.serverMemo,
            updates: [
              { type: 'syncInput', payload: { id: 's1', name: 'password', value: VIHENTAI_DEFAULT_GATE_PASSWORD } },
              { type: 'callMethod', payload: { id: 'c1', method: 'submit', params: [] } }
            ]
          },
          signal
        });
        if (gateRes.setCookies?.length) {
          const pairs = gateRes.setCookies.map((c) => c.split(';')[0]).filter(Boolean);
          if (pairs.length) {
            state.cookieHeader = [state.cookieHeader, ...pairs].filter(Boolean).join('; ');
          }
        }
        res = await httpRequest(urlToFetch, {
          proxyUrl: state.proxyUrl,
          headers: state.cookieHeader ? { Cookie: state.cookieHeader } : {},
          signal
        });
      }
    }
    return res;
  };

  try {
    return await fetchWithGate(targetUrl);
  } catch (err) {
    if (signal?.aborted) throw err;
    const parsed = new URL(targetUrl);
    if (parsed.hostname.toLowerCase().endsWith('vi-hentai.moe')) {
      const mirrorUrl = new URL(`${parsed.pathname}${parsed.search}`, VIHENTAI_MIRROR_ORIGIN).toString();
      return await fetchWithGate(mirrorUrl);
    }
    throw err;
  }
}

async function saveImageBufferAsJpg(buffer, targetDir, pageBaseName, sourceUrl, signal) {
  let detected = detectImageExtension(buffer);
  if (!detected) {
    try {
      const urlExt = path.extname(new URL(sourceUrl).pathname).toLowerCase();
      if (urlExt) detected = urlExt;
    } catch {
      // ignore
    }
  }
  if (!detected) detected = '.jpg';

  const finalJpgPath = path.join(targetDir, `${pageBaseName}.jpg`);
  if (detected === '.jpg') {
    await fs.writeFile(finalJpgPath, buffer);
    return finalJpgPath;
  }

  const tempSrcPath = path.join(targetDir, `${pageBaseName}${detected === '.jpeg' ? '.jpeg' : detected}`);
  await fs.writeFile(tempSrcPath, buffer);
  const res = await convertImageFileToJpg(tempSrcPath, { signal, force: true });
  return res.outputPath;
}

async function downloadPageImage(pageInfo, chapterDir, pageBaseName, referer, state, signal) {
  const candidates = [pageInfo.url, pageInfo.fallbackUrl].filter(Boolean);
  let lastError = null;
  for (const imgUrl of candidates) {
    try {
      const res = await httpRequest(imgUrl, {
        proxyUrl: state.proxyUrl,
        headers: {
          Referer: referer,
          ...(state.cookieHeader ? { Cookie: state.cookieHeader } : {})
        },
        responseType: 'buffer',
        signal,
        timeoutMs: 45000
      });
      if (!res.buffer || res.buffer.length === 0) {
        throw new Error('Ảnh tải về bị rỗng');
      }
      return await saveImageBufferAsJpg(res.buffer, chapterDir, pageBaseName, imgUrl, signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
    }
  }
  throw lastError || new Error(`Không tải được ảnh ${pageInfo.url}`);
}

async function downloadChapterPages(pages, chapterDir, referer, state, context, signal) {
  await ensureDirectory(chapterDir);
  const padWidth = Math.max(2, String(Math.max(1, pages.length)).length);
  const concurrency = 5;
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < pages.length) {
      if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
      if (context.maxItems > 0 && context.downloadedCount >= context.maxItems) {
        return;
      }
      const idx = nextIndex;
      nextIndex += 1;
      const pageInfo = pages[idx];
      const pageBaseName = String(idx + 1).padStart(padWidth, '0');
      const savedPath = await downloadPageImage(pageInfo, chapterDir, pageBaseName, referer, state, signal);
      context.downloadedCount += 1;
      context.onProgress?.({
        tool: context.toolName,
        downloadedCount: context.downloadedCount,
        lastMessage: `${context.chapterLabel}: ${path.basename(savedPath)} (${idx + 1}/${pages.length})`.slice(0, 140)
      });
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, pages.length) }, () => worker()));
}

/**
 * Download manga (single chapter or all chapters of a series) from vi-hentai or nhattruyenqq as .jpg files.
 */
export async function downloadMangaSiteItem(item, options = {}, onProgress = null, signal = null) {
  if (options.mediaType === 'video') {
    throw new Error('Trang manga này chỉ có ảnh, hãy chọn "Chỉ tải Ảnh" hoặc "Cả Ảnh & Video".');
  }

  const outputDir = await ensureDirectory(options.outputDir);
  const proxyUrl = options.proxyUrl || null;
  const maxItems = Math.max(0, Number(options.maxItems) || 0);
  const state = {
    proxyUrl,
    cookieHeader: await buildCookieHeaderFromOptions(options, item.url)
  };
  const parsedUrl = new URL(item.url);
  const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
  const context = {
    toolName:
      item.platform === 'vihentai'
        ? 'vi-hentai'
        : item.platform === 'hentaivnreal'
          ? 'hentaivnreal'
          : 'nhattruyenqq',
    downloadedCount: 0,
    maxItems,
    chapterLabel: '',
    onProgress
  };

  let mangaTitle = '';
  let chapters = [];

  if (item.platform === 'vihentai') {
    if (pathParts[0] !== 'truyen' || !pathParts[1]) {
      throw new Error(`Hãy nhập link truyện hoặc link chương của vi-hentai (vd: https://vi-hentai.moe/truyen/ten-truyen): ${item.url}`);
    }
    const isSingleChapter = pathParts.length >= 3;
    const res = await fetchViHentaiPage(item.url, state, signal);
    const activeUrl = res.url || item.url;

    if (isSingleChapter) {
      const pageTitleMatch = res.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const rawTitle = pageTitleMatch ? stripTags(pageTitleMatch[1]).split(' - Việt Hentai')[0].trim() : '';
      mangaTitle = pathParts[1];
      chapters = [{ url: activeUrl, name: rawTitle || pathParts[2], html: res.text }];
    } else {
      const parsed = parseViHentaiMangaHtml(res.text, activeUrl);
      mangaTitle = parsed.title;
      chapters = parsed.chapters;
    }
  } else if (item.platform === 'nhattruyenqq') {
    if (pathParts[0] !== 'truyen-tranh' || !pathParts[1]) {
      throw new Error(`Hãy nhập link truyện hoặc link chương của nhattruyenqq (vd: https://nhattruyenqq.com/truyen-tranh/ten-truyen): ${item.url}`);
    }
    const isSingleChapter = pathParts.length >= 3;
    const res = await httpRequest(item.url, {
      proxyUrl,
      headers: state.cookieHeader ? { Cookie: state.cookieHeader } : {},
      signal
    });

    if (isSingleChapter) {
      const chParsed = parseNhatTruyenChapterHtml(res.text, item.url);
      mangaTitle = chParsed.mangaTitle;
      chapters = [{ url: item.url, name: chParsed.chapterName, pages: chParsed.pages }];
    } else {
      const parsed = parseNhatTruyenMangaHtml(res.text, item.url);
      mangaTitle = parsed.title;
      chapters = parsed.chapters;
      if (parsed.comicSlug) {
        try {
          const apiUrl = `${parsedUrl.origin}/Comic/Services/ComicService.asmx/ChapterList?slug=${encodeURIComponent(parsed.comicSlug)}`;
          const apiRes = await httpRequest(apiUrl, {
            proxyUrl,
            headers: {
              Referer: item.url,
              Accept: 'application/json, text/javascript, */*; q=0.01',
              ...(state.cookieHeader ? { Cookie: state.cookieHeader } : {})
            },
            signal
          });
          const apiJson = JSON.parse(apiRes.text);
          const apiChapters = parseNhatTruyenChapterListApi(apiJson, parsed.comicSlug, item.url);
          if (apiChapters.length > 0) {
            chapters = apiChapters;
          }
        } catch {
          // Keep HTML-parsed chapters if ChapterList API fails
        }
      }
    }
  } else if (item.platform === 'hentaivnreal') {
    if (pathParts[0] !== 'truyen' || !pathParts[1]) {
      throw new Error(`Hãy nhập link truyện hoặc link chương của hentaivnreal (vd: https://hentaivnreal.com/truyen/ten-truyen): ${item.url}`);
    }
    const isSingleChapter = pathParts.length >= 3;
    const res = await httpRequest(item.url, {
      proxyUrl,
      headers: state.cookieHeader ? { Cookie: state.cookieHeader } : {},
      signal
    });

    if (isSingleChapter) {
      const chParsed = parseHentaivnRealChapterHtml(res.text, item.url);
      mangaTitle = chParsed.mangaTitle;
      chapters = [{ url: item.url, name: chParsed.chapterName, pages: chParsed.pages }];
    } else {
      const parsed = parseHentaivnRealMangaHtml(res.text, item.url);
      mangaTitle = parsed.title;
      chapters = parsed.chapters;
    }
  } else {
    throw new Error(`Nền tảng manga không được hỗ trợ: ${item.platform}`);
  }

  if (!chapters.length) {
    throw new Error('Không tìm thấy tập / chương nào để tải từ đường dẫn này.');
  }

  const seriesDir = path.join(outputDir, sanitizeFolderName(mangaTitle, item.platform));
  await ensureDirectory(seriesDir);

  const chapPadWidth = Math.max(2, String(chapters.length).length);
  const usedChapterDirs = new Set();

  for (let i = 0; i < chapters.length; i += 1) {
    if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
    if (maxItems > 0 && context.downloadedCount >= maxItems) break;

    const chap = chapters[i];
    const chapPrefix = chapters.length > 1 ? `${String(i + 1).padStart(chapPadWidth, '0')}_` : '';
    const cleanChapName = sanitizeFolderName(chap.name, `chuong_${i + 1}`);
    let chapterFolderName = `${chapPrefix}${cleanChapName}`;
    let suffix = 1;
    while (usedChapterDirs.has(chapterFolderName.toLowerCase())) {
      chapterFolderName = `${chapPrefix}${cleanChapName}_${suffix}`;
      suffix += 1;
    }
    usedChapterDirs.add(chapterFolderName.toLowerCase());

    const chapterDir = path.join(seriesDir, chapterFolderName);
    context.chapterLabel = `[${i + 1}/${chapters.length}] ${chap.name}`;
    onProgress?.({
      tool: context.toolName,
      downloadedCount: context.downloadedCount,
      lastMessage: `Đang đọc ${context.chapterLabel}`.slice(0, 140)
    });

    let pages = chap.pages || null;
    let referer = chap.url;
    if (!pages) {
      if (item.platform === 'vihentai') {
        const chHtml = chap.html || (await fetchViHentaiPage(chap.url, state, signal)).text;
        const imgUrls = parseViHentaiChapterHtml(chHtml);
        pages = imgUrls.map((u) => ({ url: u, fallbackUrl: '' }));
        referer = new URL(chap.url).origin + '/';
      } else if (item.platform === 'hentaivnreal') {
        const chRes = await httpRequest(chap.url, {
          proxyUrl,
          headers: state.cookieHeader ? { Cookie: state.cookieHeader } : {},
          signal
        });
        const chParsed = parseHentaivnRealChapterHtml(chRes.text, chap.url);
        pages = chParsed.pages;
        referer = `${parsedUrl.origin}/`;
      } else {
        const chRes = await httpRequest(chap.url, {
          proxyUrl,
          headers: state.cookieHeader ? { Cookie: state.cookieHeader } : {},
          signal
        });
        const chParsed = parseNhatTruyenChapterHtml(chRes.text, chap.url);
        pages = chParsed.pages;
        referer = `${parsedUrl.origin}/`;
      }
    }

    if (!pages || pages.length === 0) {
      continue;
    }

    await downloadChapterPages(pages, chapterDir, referer, state, context, signal);
  }

  return {
    tool: context.toolName,
    downloadedCount: context.downloadedCount,
    outputDir: seriesDir
  };
}
