import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import { CACHE_TAGS, type CacheTag } from "@/lib/cache-tags";

const STAFF_ROLES = new Set(["admin", "president", "vice_president", "secretary"]);

const BACKEND_URL = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);

function answer(status: number) {
  return new NextResponse(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** The API decides who is signed in; anything but a working staff account is refused. */
async function isStaff(session: string): Promise<boolean> {
  const response = await fetch(`${BACKEND_URL}/api/v1/auth/me`, {
    headers: { Cookie: `cse_admin_session=${session}` },
    cache: "no-store",
  });
  if (!response.ok) return false;
  const user = (await response.json()) as {
    role?: string;
    must_change_password?: boolean;
  };
  return !user.must_change_password && STAFF_ROLES.has(user.role ?? "");
}

/** Called by the admin panel after the API has confirmed a change. */
export async function POST(request: NextRequest) {
  const session = request.cookies.get("cse_admin_session")?.value;
  if (!session) return answer(401);

  let tag: unknown;
  try {
    tag = ((await request.json()) as { tag?: unknown }).tag;
  } catch {
    return answer(400);
  }
  if (!CACHE_TAGS.includes(tag as CacheTag)) return answer(400);

  try {
    if (!(await isStaff(session))) return answer(403);
  } catch {
    return answer(502);
  }

  // Expired at once: the next visitor waits for fresh content, never sees the old.
  revalidateTag(tag as CacheTag, { expire: 0 });
  return answer(204);
}
