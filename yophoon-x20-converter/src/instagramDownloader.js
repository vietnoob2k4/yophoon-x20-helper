import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDirectory, sanitizeFilenameStem } from './config.js';
import { buildCookieHeaderFromOptions, httpRequest } from './httpClient.js';
import { detectImageExtension } from './imageCompatibility.js';

const IG_APP_ID = '936619743392459';
const IG_ASBD_ID = '359341';
const RESERVED_IG_SEGMENTS = new Set([
  'p',
  'reel',
  'reels',
  'tv',
  'stories',
  'explore',
  'accounts',
  'direct',
  'directory',
  'about',
  'legal',
  'developer',
  'api'
]);

const TARGET_RELAY_OPS = new Set([
  'PolarisProfilePostsTabContentQuery_connection',
  'PolarisProfileReelsTabContentQuery_connection',
  'PolarisPostRootQuery',
  'PolarisProfilePageContentQuery'
]);

export function parseInstagramTarget(rawUrl) {
  const parsed = new URL(String(rawUrl || '').trim());
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length === 0) {
    throw new Error(`Không nhận diện được trang Instagram từ URL: ${rawUrl}`);
  }

  if ((parts[0] === 'p' || parts[0] === 'reel' || parts[0] === 'reels' || parts[0] === 'tv') && parts[1]) {
    return { kind: 'post', shortcode: parts[1], username: 'instagram' };
  }

  if (parts[0] === 'share' && parts[2]) {
    return { kind: 'post', shortcode: parts[2], username: 'instagram' };
  }

  const username = parts[0].replace(/^@/, '');
  if (!username || RESERVED_IG_SEGMENTS.has(username.toLowerCase())) {
    throw new Error(`Chưa hỗ trợ loại đường dẫn Instagram này: ${rawUrl}`);
  }

  const sub = (parts[1] || '').toLowerCase();
  if (sub === 'reels') {
    return { kind: 'profile_reels', username, photosOnly: false };
  }
  return { kind: 'profile_posts', username, photosOnly: sub === 'photos' };
}

export function extractInstagramTokens(html, cookieHeader = '') {
  const text = String(html || '');
  let eqmc = {};
  const eqmcMatch = text.match(/<script[^>]*id=["']__eqmc["'][^>]*>([\s\S]*?)<\/script>/i);
  if (eqmcMatch) {
    try {
      eqmc = JSON.parse(eqmcMatch[1]);
    } catch {
      eqmc = {};
    }
  }
  const lsdMatch =
    text.match(/"LSD",\[\],\{"token":"([^"]+)"\}/) ||
    text.match(/"lsd":"([^"]+)"/);
  const dtsgMatch =
    text.match(/"DTSGInitialData",\[\],\{"token":"([^"]+)"\}/) ||
    text.match(/"DTSGInitData",\[\],\{"token":"([^"]+)"\}/) ||
    text.match(/"dtsg":\{"token":"([^"]+)"/);
  const uidMatch = text.match(/"profile_id":"(\d+)"/);
  const actorMatch =
    text.match(/"actorID":"(\d+)"/) ||
    text.match(/"USER_ID":"(\d+)"/) ||
    cookieHeader.match(/(?:^|;\s*)ds_user_id=(\d+)/i);
  const csrfFromCookie = cookieHeader.match(/(?:^|;\s*)csrftoken=([^;]+)/i);
  const csrfFromHtml = text.match(/"csrf_token":"([^"]+)"/);

  return {
    lsd: eqmc.l || (lsdMatch ? lsdMatch[1] : ''),
    fbDtsg: eqmc.f || (dtsgMatch ? dtsgMatch[1] : ''),
    profileId: uidMatch ? uidMatch[1] : '',
    actorId: actorMatch ? actorMatch[1] : '0',
    csrfToken: csrfFromCookie ? csrfFromCookie[1] : csrfFromHtml ? csrfFromHtml[1] : ''
  };
}

export function parseInstagramJson(rawText) {
  let text = String(rawText || '').trim();
  const braceIdx = text.indexOf('{');
  if (braceIdx > 0 && /^for\s*\(\s*;\s*;\s*\)\s*;?/i.test(text.slice(0, braceIdx))) {
    text = text.slice(braceIdx);
  }
  return JSON.parse(text);
}

function computeJazoest(fbDtsg) {
  if (!fbDtsg) return '';
  let sum = 0;
  for (let i = 0; i < fbDtsg.length; i += 1) {
    sum += fbDtsg.charCodeAt(i);
  }
  return `2${sum}`;
}

export function extractInstagramJsUrlsFromHtml(html, baseOrigin = 'https://www.instagram.com') {
  const text = String(html || '');
  const urls = new Set();

  for (const m of text.matchAll(/href="(https?:\/\/[^"]+\/rsrc\.php\/[^"]+\.js)"/g)) {
    const u = m[1];
    if (u.startsWith('https://static.cdninstagram.com/') || u.startsWith(`${baseOrigin}/`)) {
      urls.add(u);
    }
  }
  if (urls.size === 0) {
    for (const m of text.matchAll(/https:\\\/\\\/static\.cdninstagram\.com\\\/rsrc\.php\\\/[^"\\]+\.js|https:\\\/\\\/static\.cdninstagram\.com\\\/rsrc\.php\\\/[^"]+\.js/g)) {
      urls.add(m[0].replace(/\\\//g, '/'));
    }
  }
  return Array.from(urls);
}

export function parseRelayDocIdsFromJs(jsText, outMap = {}, outParamsMap = {}) {
  const src = String(jsText || '');
  for (const m of src.matchAll(
    /__d\("([A-Za-z0-9_]+)_instagramRelayOperation",\[\],\(function\([^)]+\).+?exports="([^"]+)"/g
  )) {
    if (TARGET_RELAY_OPS.has(m[1])) {
      outMap[m[1]] = m[2];
    }
  }
  for (const m of src.matchAll(
    /__d\("([A-Za-z0-9_]+)(?:\.graphql|\$Parameters)",\[([^\]]*)\]/g
  )) {
    const opName = m[1];
    if (!TARGET_RELAY_OPS.has(opName)) continue;
    const providers = [];
    for (const depMatch of m[2].matchAll(/"([A-Za-z0-9_]+)\.relayprovider"/g)) {
      if (!providers.includes(depMatch[1])) {
        providers.push(depMatch[1]);
      }
    }
    if (providers.length > 0) {
      outParamsMap[opName] = providers;
    }
  }
  return outMap;
}

function findEdgesConnection(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 6) return null;
  if (Array.isArray(obj.edges)) return obj;
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = findEdgesConnection(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function pickBestCandidate(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  let best = candidates[0];
  let bestArea = (Number(best?.width) || 0) * (Number(best?.height) || 0);
  for (let i = 1; i < candidates.length; i += 1) {
    const c = candidates[i];
    const area = (Number(c?.width) || 0) * (Number(c?.height) || 0);
    if (area > bestArea) {
      best = c;
      bestArea = area;
    }
  }
  return best;
}

function formatIgDatePrefix(takenAt) {
  const sec = Number(takenAt);
  if (!Number.isFinite(sec) || sec <= 0) return '00000000';
  const d = new Date(sec * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function extractMediaFromInstagramNode(rawNode, mediaType = 'both') {
  const node =
    rawNode?.media && typeof rawNode.media === 'object' ? rawNode.media : rawNode;
  if (!node || typeof node !== 'object') return [];
  const items = Array.isArray(node.carousel_media) && node.carousel_media.length > 0 ? node.carousel_media : [node];
  const shortcode = String(node.code || node.pk || node.id || 'post');
  const datePrefix = formatIgDatePrefix(node.taken_at || node.created_at);
  const out = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const entry = items[idx];
    if (!entry) continue;
    const hasVideo = Array.isArray(entry.video_versions) && entry.video_versions.length > 0;
    if (mediaType === 'image' && hasVideo) continue;
    if (mediaType === 'video' && !hasVideo) continue;

    if (hasVideo) {
      const vid = pickBestCandidate(entry.video_versions);
      if (vid?.url) {
        out.push({
          kind: 'video',
          url: vid.url,
          ext: '.mp4',
          filenameBase: `${datePrefix}_${shortcode}_${String(idx + 1).padStart(2, '0')}`
        });
      }
      continue;
    }

    const img = pickBestCandidate(entry.image_versions2?.candidates);
    if (img?.url) {
      out.push({
        kind: 'image',
        url: img.url,
        ext: '.jpg',
        filenameBase: `${datePrefix}_${shortcode}_${String(idx + 1).padStart(2, '0')}`
      });
    }
  }
  return out;
}

async function resolveInstagramDocIds(pageUrl, html, proxyUrl, signal, baseOrigin, requiredOp, cookieHeader) {
  let jsUrls = extractInstagramJsUrlsFromHtml(html, baseOrigin);
  // Request without Sec-Fetch headers returns the compact preload list (~6 JS files)
  if (jsUrls.length === 0 || jsUrls.length > 25) {
    const preloadRes = await httpRequest(pageUrl, {
      proxyUrl,
      headers: {
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      signal
    }).catch(() => null);
    if (preloadRes?.text) {
      const compactUrls = extractInstagramJsUrlsFromHtml(preloadRes.text, baseOrigin);
      if (compactUrls.length > 0 && compactUrls.length <= 40) {
        jsUrls = compactUrls;
      } else if (jsUrls.length === 0 && compactUrls.length > 0) {
        jsUrls = compactUrls;
      }
    }
  }

  const docIds = {};
  const relayParams = {};
  const batchSize = 8;
  for (let i = 0; i < jsUrls.length; i += batchSize) {
    if (signal?.aborted) break;
    const batch = jsUrls.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (jsUrl) => {
        try {
          const jsRes = await httpRequest(jsUrl, { proxyUrl, signal, timeoutMs: 25000 });
          parseRelayDocIdsFromJs(jsRes.text, docIds, relayParams);
        } catch {
          // Ignore individual bundle fetch error
        }
      })
    );
    if (
      (requiredOp ? docIds[requiredOp] : docIds.PolarisProfilePostsTabContentQuery_connection) &&
      (!requiredOp || relayParams[requiredOp] || i >= 8)
    ) {
      break;
    }
  }
  return { docIds, relayParams };
}

function mergeCookies(existingHeader, setCookies) {
  if (!Array.isArray(setCookies) || setCookies.length === 0) return existingHeader;
  const map = new Map();
  for (const part of String(existingHeader || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) map.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  for (const raw of setCookies) {
    const first = String(raw || '').split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0) map.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/**
 * Bulk-download posts/reels/images from an Instagram profile or post using user cookies and Relay GraphQL.
 */
export async function downloadInstagramBulk(item, options = {}) {
  const {
    outputDir,
    proxyUrl = null,
    mediaType = 'both',
    maxItems = 0,
    downloadedImagePaths,
    downloadedVideoPaths,
    onProgress,
    signal,
    baseUrl = 'https://www.instagram.com'
  } = options;
  const igOrigin = baseUrl.replace(/\/$/, '');

  let cookieHeader = await buildCookieHeaderFromOptions(options, item.url);
  if (!cookieHeader || !/(?:^|;\s*)sessionid=[^;]+/i.test(cookieHeader)) {
    throw new Error(
      'Instagram yêu cầu đăng nhập (cookie có sessionid) để tải hàng loạt trang cá nhân. Hãy chọn "Cookies đăng nhập" → "Dùng file cookies.txt" hoặc "Dán cookies trực tiếp" từ trình duyệt đã đăng nhập instagram.com rồi thử lại.'
    );
  }

  const target = parseInstagramTarget(item.url);
  const pageUrl =
    target.kind === 'post'
      ? `${igOrigin}/p/${target.shortcode}/`
      : `${igOrigin}/${target.username}/`;

  onProgress?.({
    tool: 'instagram-web',
    downloadedCount: 0,
    lastMessage: `Đang kết nối Instagram @${target.username}...`
  });

  const pageRes = await httpRequest(pageUrl, {
    proxyUrl,
    headers: {
      Cookie: cookieHeader,
      'Sec-Fetch-Site': 'none',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-User': '?1',
      'Sec-Fetch-Dest': 'document'
    },
    signal
  });
  cookieHeader = mergeCookies(cookieHeader, pageRes.setCookies);

  if (pageRes.url?.includes('/accounts/login') || /"require_login":true/i.test(pageRes.text || '')) {
    throw new Error(
      'Cookie Instagram đã hết hạn hoặc chưa đăng nhập. Hãy xuất lại file cookies.txt mới từ instagram.com.'
    );
  }

  const queryOp =
    target.kind === 'post'
      ? 'PolarisPostRootQuery'
      : target.kind === 'profile_reels'
        ? 'PolarisProfileReelsTabContentQuery_connection'
        : 'PolarisProfilePostsTabContentQuery_connection';

  const rootFieldName =
    target.kind === 'post'
      ? 'xdt_shortcode_media'
      : target.kind === 'profile_reels'
        ? 'fetch__XDTUserDict'
        : 'xdt_api__v1__feed__user_timeline_graphql_connection';

  const tokens = extractInstagramTokens(pageRes.text, cookieHeader);
  const { docIds, relayParams } = await resolveInstagramDocIds(
    pageUrl,
    pageRes.text,
    proxyUrl,
    signal,
    igOrigin,
    queryOp,
    cookieHeader
  );

  const docId = docIds[queryOp];
  if (!docId) {
    throw new Error(`Không tìm thấy GraphQL doc_id (${queryOp}) từ trang Instagram.`);
  }

  const targetFolder = path.join(outputDir, 'instagram', sanitizeFilenameStem(target.username) || 'instagram');
  await ensureDirectory(targetFolder);

  let downloadedCount = 0;
  let userId = tokens.profileId;

  const fetchUserIdIfNeeded = async () => {
    if (userId) return userId;
    try {
      const profileInfoRes = await httpRequest(
        `${igOrigin}/api/v1/users/web_profile_info/?username=${encodeURIComponent(target.username)}`,
        {
          proxyUrl,
          headers: {
            Accept: '*/*',
            Cookie: cookieHeader,
            'X-IG-App-ID': IG_APP_ID,
            'X-ASBD-ID': IG_ASBD_ID,
            'X-CSRFToken': tokens.csrfToken,
            'X-Requested-With': 'XMLHttpRequest',
            Referer: pageUrl
          },
          signal,
          allowErrorStatus: true
        }
      );
      const infoJson = parseInstagramJson(profileInfoRes.text || '{}');
      userId = String(infoJson?.data?.user?.id || infoJson?.data?.user?.pk || '');
    } catch {
      // ignore
    }
    if (userId || !docIds.PolarisProfilePageContentQuery) return userId;
    const form = new URLSearchParams({
      lsd: tokens.lsd,
      ...(tokens.fbDtsg ? { fb_dtsg: tokens.fbDtsg } : {}),
      doc_id: docIds.PolarisProfilePageContentQuery,
      variables: JSON.stringify({ enable_integrity_filters: true, username: target.username })
    });
    const res = await httpRequest(`${igOrigin}/api/graphql`, {
      proxyUrl,
      method: 'POST',
      headers: {
        Accept: '*/*',
        Cookie: cookieHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-IG-App-ID': IG_APP_ID,
        'X-ASBD-ID': IG_ASBD_ID,
        'X-FB-LSD': tokens.lsd,
        'X-CSRFToken': tokens.csrfToken,
        'X-Requested-With': 'XMLHttpRequest',
        Referer: pageUrl
      },
      body: form.toString(),
      signal,
      allowErrorStatus: true
    });
    try {
      const parsed = parseInstagramJson(res.text || '{}');
      userId = String(parsed?.data?.user?.id || parsed?.data?.user?.pk || '');
    } catch {
      // ignore
    }
    return userId;
  };

  const runGraphqlLoop = async (opName, fieldName, modeKind) => {
    const activeDocId = docIds[opName];
    if (!activeDocId) return 0;
    let afterCursor = null;
    let hasNext = true;
    let totalNodesSeen = 0;

    while (hasNext) {
      if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
      if (maxItems > 0 && downloadedCount >= maxItems) break;

      let variables;
      if (modeKind === 'post') {
        variables = { shortcode: target.shortcode };
      } else if (modeKind === 'profile_reels') {
        const uid = await fetchUserIdIfNeeded();
        if (!uid) throw new Error(`Không lấy được user_id cho @${target.username}`);
        variables = {
          after: afterCursor,
          data: { include_feed_video: true, page_size: 12, target_user_id: uid },
          first: 12,
          id: uid
        };
      } else {
        variables = {
          after: afterCursor,
          before: null,
          data: {
            count: 12,
            include_reel_media_seen_timestamp: true,
            include_relationship_info: true,
            latest_besties_reel_media: true,
            latest_reel_media: true
          },
          first: 12,
          include_multi_captions: true,
          last: null,
          username: target.username
        };
      }

      for (const paramName of relayParams[opName] || []) {
        const key = `__relay_internal__pv__${paramName}relayprovider`;
        if (!(key in variables)) {
          variables[key] = paramName !== 'PolarisSEOIsCrawler';
        }
      }
      if (modeKind === 'profile_posts' && !('__relay_internal__pv__PolarisSEOIsCrawlerrelayprovider' in variables)) {
        variables.__relay_internal__pv__PolarisSEOIsCrawlerrelayprovider = false;
      }

      const form = new URLSearchParams({
        av: tokens.actorId || '0',
        __d: 'www',
        __user: '0',
        __a: '1',
        __comet_req: '7',
        lsd: tokens.lsd,
        ...(tokens.fbDtsg ? { fb_dtsg: tokens.fbDtsg, jazoest: computeJazoest(tokens.fbDtsg) } : {}),
        fb_api_caller_class: 'RelayModern',
        fb_api_req_friendly_name: opName,
        server_timestamps: 'true',
        doc_id: activeDocId,
        variables: JSON.stringify(variables)
      });

      const gqlRes = await httpRequest(`${igOrigin}/graphql/query`, {
        proxyUrl,
        method: 'POST',
        headers: {
          Accept: '*/*',
          Cookie: cookieHeader,
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-FB-Friendly-Name': opName,
          'X-Root-Field-Name': fieldName,
          'X-IG-App-ID': IG_APP_ID,
          'X-ASBD-ID': IG_ASBD_ID,
          'X-FB-LSD': tokens.lsd,
          'X-CSRFToken': tokens.csrfToken,
          'X-IG-Max-Touch-Points': '0',
          'X-Requested-With': 'XMLHttpRequest',
          Origin: igOrigin,
          Referer: pageUrl,
          'Sec-Fetch-Dest': 'empty',
          'Sec-Fetch-Mode': 'cors',
          'Sec-Fetch-Site': 'same-origin'
        },
        body: form.toString(),
        signal,
        allowErrorStatus: true
      });
      cookieHeader = mergeCookies(cookieHeader, gqlRes.setCookies);

      let payload;
      try {
        payload = parseInstagramJson(gqlRes.text || '{}');
      } catch {
        const bodySample = String(gqlRes.text || '');
        if (gqlRes.status === 401 || /accounts\/login/i.test(bodySample)) {
          throw new Error('Cookie Instagram không hợp lệ hoặc đã hết hạn.');
        }
        if (/challenge|checkpoint|consent/i.test(bodySample)) {
          throw new Error('Tài khoản Instagram đang bị yêu cầu xác minh (checkpoint/challenge) trên trình duyệt.');
        }
        const titleMatch = bodySample.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const hint = titleMatch ? titleMatch[1].trim() : bodySample.replace(/\s+/g, ' ').slice(0, 120);
        throw new Error(`Instagram trả về phản hồi không hợp lệ (HTTP ${gqlRes.status}${hint ? `: ${hint}` : ''}).`);
      }

      if (payload.require_login || gqlRes.status === 401) {
        throw new Error(
          payload.message || 'Instagram yêu cầu đăng nhập lại (cookie hết hạn hoặc thiếu sessionid).'
        );
      }
      if (gqlRes.status === 429) {
        throw new Error('Instagram đang giới hạn tốc độ (HTTP 429). Hãy thử lại sau ít phút.');
      }

      let nodes = [];
      let pageInfo = null;
      if (modeKind === 'post') {
        const postMedia =
          payload?.data?.xdt_shortcode_media ||
          payload?.data?.xdt_api__v1__media__shortcode__web_info?.items?.[0];
        if (postMedia) nodes = [postMedia];
        hasNext = false;
      } else {
        const conn =
          payload?.data?.xdt_api__v1__feed__user_timeline_graphql_connection ||
          findEdgesConnection(payload?.data);
        const edges = Array.isArray(conn?.edges) ? conn.edges : [];
        nodes = edges.map((e) => e?.node).filter(Boolean);
        pageInfo = conn?.page_info || null;
        hasNext = Boolean(pageInfo?.has_next_page && pageInfo?.end_cursor);
        afterCursor = pageInfo?.end_cursor || null;
      }

      if (nodes.length === 0) {
        if (Array.isArray(payload.errors) && payload.errors.length > 0 && totalNodesSeen === 0) {
          const firstErr = payload.errors[0]?.message || payload.errors[0]?.summary || 'Lỗi Instagram GraphQL';
          throw new Error(`Instagram GraphQL báo lỗi: ${firstErr}`);
        }
        break;
      }

      totalNodesSeen += nodes.length;

      for (const rawNode of nodes) {
        if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
        const node = rawNode?.media && typeof rawNode.media === 'object' ? rawNode.media : rawNode;
        if (target.photosOnly && Array.isArray(node.video_versions) && node.video_versions.length > 0 && !node.carousel_media) {
          continue;
        }
        const mediaItems = extractMediaFromInstagramNode(node, mediaType);
        for (const m of mediaItems) {
          if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
          if (maxItems > 0 && downloadedCount >= maxItems) break;

          const fileRes = await httpRequest(m.url, {
            proxyUrl,
            headers: { Referer: `${igOrigin}/` },
            responseType: 'buffer',
            signal,
            timeoutMs: 60000
          });
          const detectedExt = m.kind === 'image' ? detectImageExtension(fileRes.buffer) || '.jpg' : '.mp4';
          const outPath = path.join(targetFolder, `${m.filenameBase}${detectedExt}`);
          await fs.writeFile(outPath, fileRes.buffer);
          downloadedCount += 1;

          if (m.kind === 'image') {
            downloadedImagePaths?.add(outPath);
          } else {
            downloadedVideoPaths?.add(outPath);
          }

          onProgress?.({
            tool: 'instagram-web',
            downloadedCount,
            lastMessage: `@${target.username}: ${path.basename(outPath)}`.slice(0, 140)
          });
        }
        if (maxItems > 0 && downloadedCount >= maxItems) break;
      }
    }

    return totalNodesSeen;
  };

  const postsSeen = await runGraphqlLoop(queryOp, rootFieldName, target.kind);

  // If a profile's main grid returned 0 items (e.g. Reels-only account), also try the Reels tab
  if (
    postsSeen === 0 &&
    target.kind === 'profile_posts' &&
    !target.photosOnly &&
    mediaType !== 'image' &&
    docIds.PolarisProfileReelsTabContentQuery_connection
  ) {
    await runGraphqlLoop(
      'PolarisProfileReelsTabContentQuery_connection',
      'fetch__XDTUserDict',
      'profile_reels'
    ).catch(() => 0);
  }

  if (downloadedCount === 0) {
    throw new Error(
      `Không tìm thấy ảnh/video nào để tải từ @${target.username} (tài khoản trống, riêng tư hoặc Instagram trả về danh sách rỗng).`
    );
  }

  return {
    tool: 'instagram-web',
    downloadedCount,
    outputDir: targetFolder
  };
}
