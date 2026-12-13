import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const PROXY_TIMEOUT_MS = 12_000
const allowedProtocols = new Set(['http:', 'https:'])

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) { return forward(request, context) }
export async function POST(request: Request, context: { params: Promise<{ path: string[] }> }) { return forward(request, context) }
export async function PATCH(request: Request, context: { params: Promise<{ path: string[] }> }) { return forward(request, context) }
export async function PUT(request: Request, context: { params: Promise<{ path: string[] }> }) { return forward(request, context) }
export async function DELETE(request: Request, context: { params: Promise<{ path: string[] }> }) { return forward(request, context) }

function customerSiteUrl() {
  const configured = process.env.CUSTOMER_SITE_URL?.trim()
  if (!configured) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('CUSTOMER_SITE_URL is required in production')
    }
    return new URL('http://localhost:3000')
  }

  const url = new URL(configured)
  if (!allowedProtocols.has(url.protocol)) throw new Error('CUSTOMER_SITE_URL must use http or https')
  return url
}

async function forward(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join('/')
  const body = ['GET', 'DELETE'].includes(request.method) ? undefined : await request.text()
  const headers: Record<string, string> = {}
  if (body) headers['Content-Type'] = request.headers.get('Content-Type') ?? 'application/json'
  if (process.env.ADMIN_API_KEY) headers['x-admin-key'] = process.env.ADMIN_API_KEY

  let target: URL
  try {
    target = new URL(`/api/${path}`, customerSiteUrl())
  } catch (error) {
    console.error('[account-services-proxy] Invalid server configuration', error)
    return NextResponse.json({ error: 'Account Services proxy is not configured' }, { status: 500 })
  }

  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    })
    const responseBody = await response.text()

    if (!response.ok) {
      console.error('[account-services-proxy] Upstream request failed', {
        method: request.method,
        path,
        status: response.status,
        customerOrigin: target.origin,
      })
    }

    return new NextResponse(responseBody, {
      status: response.status,
      headers: { 'Content-Type': response.headers.get('Content-Type') ?? 'application/json' },
    })
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError'
    console.error('[account-services-proxy] Upstream request error', {
      method: request.method,
      path,
      customerOrigin: target.origin,
      timedOut,
      error,
    })
    return NextResponse.json(
      { error: timedOut ? 'Customer site request timed out' : 'Customer site request failed' },
      { status: timedOut ? 504 : 502 },
    )
  }
}
