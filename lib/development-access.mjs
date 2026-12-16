export const DEVELOPMENT_ROBOTS = 'noindex, nofollow, noarchive';
export const DEVELOPMENT_ACCESS_HEADER = 'x-collegepapers-development-access';

export function isDevelopmentDeployment(env = process.env) {
  return env.VERCEL_ENV === 'preview' ||
    env.NEXT_PUBLIC_COLLEGEPAPERS_ENV === 'development';
}

export function protectDevelopmentResponse(response) {
  response.headers.set('X-Robots-Tag', DEVELOPMENT_ROBOTS);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

// Call only after the development gate succeeds. Its credentials authenticate
// the deployment, so application routes must still see their own Bearer/cookie
// authentication independently.
export function developmentRequestHeaders(request, env = process.env) {
  const headers = new Headers(request.headers);
  if (isDevelopmentDeployment(env)) {
    headers.delete(DEVELOPMENT_ACCESS_HEADER);
    if (/^Basic(?:\s|$)/i.test(headers.get('authorization') || '')) {
      headers.delete('authorization');
    }
  }
  return headers;
}

// Hash both inputs so the comparison always visits the same number of bytes.
async function credentialsMatch(received, expected) {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all(
    [received, expected].map((value) =>
      crypto.subtle.digest('SHA-256', encoder.encode(value))
    )
  );
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i];
  return difference === 0;
}

const LOCAL_DEV_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isLoopbackHost(hostHeader) {
  if (!hostHeader) return false;
  const first = hostHeader.split(',')[0].trim();
  if (!first) return false;
  try {
    const { hostname } = new URL(`http://${first}`);
    return LOCAL_DEV_HOSTNAMES.has(hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Allows password-free access only for a local `next dev` server on loopback,
 * keeping Vercel previews (`dev.collegepapers.site`) and forwarded hosts gated.
 */
export function isLocalDevServer(request, env = process.env) {
  if (env.NODE_ENV !== 'development' || env.VERCEL || env.VERCEL_ENV) {
    return false;
  }
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost && !isLoopbackHost(forwardedHost)) {
    return false;
  }
  try {
    const { hostname } = new URL(request.url);
    return LOCAL_DEV_HOSTNAMES.has(hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Returns a response only when the request must stop before application code.
export async function developmentAccessGate(request, env = process.env) {
  if (!isDevelopmentDeployment(env)) return null;
  if (isLocalDevServer(request, env)) return null;
  const password = env.DEV_ACCESS_PASSWORD;
  if (!password || password.length < 32) {
    return protectDevelopmentResponse(new Response('Development access is not configured.', {
      status: 503,
    }));
  }

  let credentials = '';
  const authorization = request.headers.get('authorization') || '';
  const basic = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization);
  if (basic) {
    try { credentials = atob(basic[1]); } catch { /* Invalid credentials. */ }
  }
  const [basicMatches, headerMatches] = await Promise.all([
    credentialsMatch(credentials, `developer:${password}`),
    credentialsMatch(request.headers.get(DEVELOPMENT_ACCESS_HEADER) || '', password),
  ]);
  if (!basicMatches && !headerMatches) {
    return protectDevelopmentResponse(new Response('Development authentication required.', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Basic realm="CollegePapers development", charset="UTF-8"' },
    }));
  }
  if (new URL(request.url).pathname === '/robots.txt') {
    return protectDevelopmentResponse(new Response('User-agent: *\nDisallow: /\n', {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    }));
  }
  return null;
}
