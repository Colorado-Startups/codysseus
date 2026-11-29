// Codysseus edge site Worker for codysseus.dev and codysseus.app.
// Serves static assets from ../docs with strict security headers, canonical apex redirects,
// and clean shortcuts to live Quality & Process pages.

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function withSecurityHeaders(res) {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    if (host === "www.codysseus.dev" || host === "www.codysseus.app") {
      const target = new URL(request.url);
      target.hostname = host.slice(4);
      return Response.redirect(target.toString(), 301);
    }

    if (url.pathname === "/healthz") {
      return withSecurityHeaders(
        new Response(
          JSON.stringify({
            ok: true,
            service: "codysseus-site",
            host,
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8" },
          }
        )
      );
    }

    const qualityBase = env.QUALITY_URL || "https://soulcraft-org.github.io/codysseus/";
    if (url.pathname === "/quality" || url.pathname === "/quality/") {
      return Response.redirect(qualityBase, 302);
    }
    if (url.pathname === "/process" || url.pathname === "/process/") {
      return Response.redirect(`${qualityBase.replace(/\/$/, "")}/process.html`, 302);
    }
    if (url.pathname === "/github" || url.pathname === "/repo") {
      return Response.redirect("https://github.com/SoulCraft-Org/codysseus", 302);
    }

    // codysseus.app opens directly into the 3D Hero Command Center; codysseus.dev serves index.html.
    if (url.pathname === "/" && host === "codysseus.app") {
      const appReq = new Request(new URL("/command-center.html", url.origin), request);
      const res = await env.ASSETS.fetch(appReq);
      return withSecurityHeaders(res);
    }

    const res = await env.ASSETS.fetch(request);
    return withSecurityHeaders(res);
  },
};
