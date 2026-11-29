import { cleanConfig, normalizeMenuUrl, validSettings } from '../public/config.js';

const limit = 16 * 1024;
const headers = { 'Cache-Control': 'no-store' };

function reply(body, status = 200) {
  return Response.json(body, { status, headers });
}

async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > limit) {
    await request.body?.cancel();
    return { error: reply({ error: 'Settings exceed 16 KiB' }, 413) };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: reply({ error: 'A JSON body is required' }, 400) };
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return { error: reply({ error: 'Settings exceed 16 KiB' }, 413) };
      }
      text += decoder.decode(value, { stream: true });
    }
    return { body: JSON.parse(text + decoder.decode()) };
  } catch {
    return { error: reply({ error: 'Invalid JSON body' }, 400) };
  } finally {
    reader.releaseLock();
  }
}

function record(row, origin) {
  return {
    revision: row.revision,
    settings: cleanConfig(JSON.parse(row.settings), origin),
    publishedAt: row.published_at
  };
}

const select = 'SELECT revision, settings, published_at FROM venue_settings WHERE id = 1';

export async function settingsResponse(request, env, origin) {
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== origin) return reply({ error: 'Same-origin publication required' }, 403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reply({ error: 'JSON content type required' }, 400);
    }
    const { body, error } = await readBody(request);
    if (error) return error;
    if (!body || !Number.isSafeInteger(body.baseRevision) || body.baseRevision < 0 ||
        !validSettings(body.settings) || Object.keys(body).length !== 2 ||
        (body.settings.menuUrl !== undefined && !normalizeMenuUrl(body.settings.menuUrl, origin))) {
      return reply({ error: 'Invalid flight settings or revision' }, 400);
    }

    try {
      if (env.PUBLISH_LIMITER) {
        const key = request.headers.get('CF-Connecting-IP') || 'local';
        if (!(await env.PUBLISH_LIMITER.limit({ key })).success) {
          return Response.json({ error: 'Too many publications. Try again in a minute.' }, {
            status: 429, headers: { ...headers, 'Retry-After': '60' }
          });
        }
      }
      const updated = await env.DB.prepare(
        `UPDATE venue_settings
         SET settings = ?, published_at = ?, revision = revision + 1
         WHERE id = 1 AND revision = ?
         RETURNING revision, settings, published_at`
      ).bind(JSON.stringify(cleanConfig(body.settings)), new Date().toISOString(), body.baseRevision).first();
      return updated ? reply(record(updated, origin)) : reply(record(await env.DB.prepare(select).first(), origin), 409);
    } catch {
      return reply({ error: 'Settings storage is temporarily unavailable' }, 503);
    }
  }

  try {
    return reply(record(await env.DB.prepare(select).first(), origin));
  } catch {
    return reply({ error: 'Settings storage is temporarily unavailable' }, 503);
  }
}
