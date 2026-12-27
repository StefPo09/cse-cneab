import { NextResponse, type NextRequest } from "next/server";

const INSTALLABLE_ROLES = new Set([
  "admin",
  "president",
  "vice_president",
  "secretary",
]);

const BACKEND_URL = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);

const manifest = {
  id: "/admin",
  name: "Consiliul Elevilor CNEAB",
  short_name: "Consiliul Elevilor",
  description:
    "Spațiul de lucru al Consiliului Școlar al Elevilor CNEAB Brașov.",
  start_url: "/admin",
  scope: "/",
  display: "standalone",
  background_color: "#FFFFFF",
  theme_color: "#02037A",
  categories: ["education"],
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
  ],
};

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = request.cookies.get("cse_admin_session")?.value;

  if (!session) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  }

  try {
    const response = await fetch(`${BACKEND_URL}/api/v1/auth/me`, {
      headers: { Cookie: `cse_admin_session=${session}` },
      cache: "no-store",
    });

    if (!response.ok) {
      return new NextResponse(null, {
        status: 404,
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      });
    }

    const user = (await response.json()) as { role?: string };
    if (!user.role || !INSTALLABLE_ROLES.has(user.role)) {
      return new NextResponse(null, {
        status: 404,
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      });
    }

    return NextResponse.json(manifest, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        Vary: "Cookie",
      },
    });
  } catch {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  }
}
