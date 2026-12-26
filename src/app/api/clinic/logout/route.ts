import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/session';
import { isCrossSite } from '@/lib/http';

export async function POST(request: Request) {
  if (isCrossSite(request)) return new Response('Forbidden', { status: 403 });
  const response = NextResponse.redirect(new URL('/clinic/login', request.url), 303);
  response.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 });
  return response;
}
