import { NextRequest, NextResponse } from 'next/server';
import { currentCaregiver } from '@/lib/session';
import { caregiverFetch } from '@/lib/vision';
export const dynamic = 'force-dynamic';
async function proxy(request: NextRequest, context: { params: Promise<{ linkId: string; path?: string[] }> }) {
  const json = (data: unknown, status: number) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
  if (!await currentCaregiver()) return json({ error: 'unauthorized' }, 401);
  if (request.method !== 'GET') {
    const origin = process.env.NODE_ENV === 'production' ? 'https://family.lisaandme.com' : new URL(request.url).origin;
    if (request.headers.get('origin') !== origin) return json({ error: 'origin_not_allowed' }, 403);
  }
  const { linkId, path = [] } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(linkId)) return json({ error: 'not_found' }, 404);
  const [section, id, action, observationId, verb] = path;
  const allowed = section === 'rules' && ((path.length === 1 && ['GET', 'POST'].includes(request.method))
    || (path.length === 2 && ['PUT', 'DELETE'].includes(request.method)) || (path.length === 3 && action === 'preview' && request.method === 'POST'))
    || section === 'deliveries' && ((path.length === 1 && request.method === 'GET') || (path.length === 3 && action === 'acknowledge' && request.method === 'POST'))
    || section === 'brief' && path.length === 1 && request.method === 'GET'
    || section === 'brief-settings' && path.length === 1 && ['GET', 'PUT'].includes(request.method)
    || section === 'concerns' && ((path.length === 1 && request.method === 'GET') || (path.length === 3 && action === 'actions' && request.method === 'POST'))
    || section === 'assistant' && path.length === 1 && request.method === 'POST'
    || section === 'floor-tests' && ((path.length === 1 && ['GET', 'POST'].includes(request.method)) || (path.length === 3 && action === 'stop' && request.method === 'POST')
      || (path.length === 3 && action === 'observations' && request.method === 'GET') || (path.length === 5 && action === 'observations' && ((verb === 'review' && request.method === 'POST') || (verb === 'evidence' && request.method === 'GET'))));
  if (!allowed || [id, observationId].some(value => value && !/^[A-Za-z0-9_-]{1,100}$/.test(value))) return json({ error: 'not_found' }, 404);
  const raw = request.method !== 'GET' ? await request.text() : undefined;
  if (raw && raw.length > 12000) return json({ error: 'request_too_large' }, 413);
  try {
    const suffix = ({ rules: 'alert-rules', deliveries: 'alert-deliveries', brief: 'daily-brief', 'brief-settings': 'brief-settings', concerns: 'care-concerns', assistant: 'alert-assistant', 'floor-tests': 'floor-tests' } as Record<string, string>)[section];
    const upstream = await caregiverFetch(`/caregiver/links/${encodeURIComponent(linkId)}/${suffix}${id ? '/' + encodeURIComponent(id) : ''}${action ? '/' + action : ''}${observationId ? '/' + encodeURIComponent(observationId) : ''}${verb ? '/' + verb : ''}`, {
      method: request.method, ...(raw ? { body: raw } : {}), signal: AbortSignal.timeout(25000),
    });
    const data = await upstream.json().catch(() => ({ error: 'invalid_alert_response' }));
    return json(data, upstream.status);
  } catch { return json({ error: 'alert_service_unavailable' }, 503); }
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE };
