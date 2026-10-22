// NOTE: [22 Oct 2026] EK - Copy for Email reads pictures through here, because assets.tina.io sends no CORS headers
// (see lib/copy-for-email.ts). This serves uploads from the site's own origin, so keep the client id scope, the
// path check, the image-only check and the CSP.
const HOST = "https://assets.tina.io";

const notFound = () => new Response(null, { status: 404 });

// The media host decodes %2F and then resolves dot segments, so a dot segment, or a slash or backslash inside a
// segment, would step out of this project's folder.
const unsafe = (part: string) => !part || part === "." || part === ".." || /[/\\]/.test(part);

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const clientId = process.env.NEXT_PUBLIC_TINA_CLIENT_ID;
  if (!clientId || path[0] !== clientId || path.some(unsafe)) return notFound();

  const upstream = await fetch(`${HOST}/${path.map(encodeURIComponent).join("/")}`).catch(() => null);
  const type = upstream?.headers.get("content-type") ?? "";
  if (!upstream?.ok || !/^image\//i.test(type)) {
    upstream?.body?.cancel().catch(() => {});
    return notFound();
  }

  return new Response(upstream.body, {
    headers: {
      "content-type": type,
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=3600",
    },
  });
}
