import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// A cheap gate only: it checks that a session cookie EXISTS, never that it is
// valid — Edge middleware cannot reach Cognito's public keys cheaply, and a
// half-verification is worse than an honest one. Every page still calls
// currentCaregiver(), which verifies the signature properly. This exists so a
// signed-out visitor lands on the sign-in page instead of a flash of chrome.
//
// Same shape for billing: a signed-in caregiver with no payment method on
// file is sent to add one before anything else, because the caregiver-first
// commercial model is "sign up and pay to see how she's doing" — but /billing
// itself, and everything sign-in-adjacent, must stay reachable or nobody
// could ever complete either step.

const PUBLIC = ['/sign-in', '/sign-up', '/verify', '/forgot-password'];
const BILLING_EXEMPT = ['/billing', ...PUBLIC];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // A bearer code authorizes only the isolated event resolver, never portal data.
  if (/^\/s\/[A-Za-z0-9_-]{43}(?:\/media)?$/.test(pathname)) {
    const response = NextResponse.next();
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return response;
  }
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  // This route verifies the Cognito token itself; avoid recursive billing checks.
  if (pathname === '/api/billing/status') return NextResponse.next();

  // Settings actions verify the session themselves. A middleware HTML redirect
  // is not a valid action response when cookies expire while a form is open.
  if (pathname === '/settings' && request.method === 'POST' && request.headers.has('next-action')) return NextResponse.next();

  const hasSession = request.cookies.has('lisa_id');
  if (!hasSession) {
    if (pathname.startsWith('/api/vision/') || pathname.startsWith('/api/alerts/')) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    const url = request.nextUrl.clone();
    url.pathname = '/sign-in';
    return NextResponse.redirect(url);
  }

  if (!BILLING_EXEMPT.some((p) => pathname.startsWith(p))) {
    let status: Response;
    try {
      const origin = process.env.NODE_ENV === 'production' ? 'https://family.lisaandme.com' : request.url;
      status = await fetch(new URL('/api/billing/status', origin), {
        headers: { cookie: request.headers.get('cookie') ?? '' },
        cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
    } catch {
      status = new Response(null, { status: 503 });
    }
    if (!status.ok) {
      if (pathname.startsWith('/api/')) return NextResponse.json({ error: status.status === 401 ? 'unauthorized' : 'billing_unavailable' }, { status: status.status === 401 ? 401 : 503, headers: { 'Cache-Control': 'no-store' } });
      const url = request.nextUrl.clone();
      url.pathname = status.status === 401 ? '/sign-in' : '/billing/start';
      url.search = status.status === 401 ? '' : '?unavailable=1';
      return NextResponse.redirect(url);
    }
    const hasPaymentMethod = (await status.json()).ready === true;
    if (!hasPaymentMethod) {
      if (pathname.startsWith('/api/vision/') || pathname.startsWith('/api/alerts/')) return NextResponse.json({ error: 'billing_required' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
      const url = request.nextUrl.clone();
      url.pathname = '/billing/start';
      return NextResponse.redirect(url);
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
