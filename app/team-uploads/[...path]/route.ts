import { readUpload, uploadRoots } from "../../../lib/team-uploads.mjs";

// Reached only through the /uploads rewrite in next.config.js, which is on when SPRINT_CONTENT_DIR is set.
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const upload = await readUpload(uploadRoots(process.env.SPRINT_CONTENT_DIR, process.cwd()), segments);
  if (!upload) return new Response("Not found", { status: 404 });
  return new Response(upload.body, {
    headers: { "content-type": upload.type, "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
