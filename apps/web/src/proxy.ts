import { type NextRequest, NextResponse } from "next/server";

const loopbackHosts = new Set(["localhost", "127.0.0.1"]);

/** Keep local page navigation on the same origin used by cookies and WebAuthn. */
export function proxy(request: NextRequest) {
	const preview = URL.parse(process.env.PREVIEW_PROXY_ORIGIN ?? "");
	const editor = URL.parse(process.env.APP_ORIGIN ?? "");
	if (
		preview &&
		editor &&
		preview.hostname !== editor.hostname &&
		request.headers.get("host")?.toLowerCase() === preview.host
	) {
		const path = request.nextUrl.pathname;
		if (path !== "/bridge.js" && !path.startsWith("/api/preview/content/"))
			return new NextResponse(null, { status: 404 });
		return NextResponse.next();
	}
	if (
		(request.method !== "GET" && request.method !== "HEAD") ||
		!/^\/(?:$|(?:en|es|fr|de|auth)(?:\/|$))/.test(request.nextUrl.pathname)
	)
		return NextResponse.next();
	const canonical = URL.parse(process.env.APP_ORIGIN ?? "");
	const incoming = URL.parse(`http://${request.headers.get("host") ?? ""}`);
	if (
		!canonical ||
		!incoming ||
		canonical.protocol !== "http:" ||
		!loopbackHosts.has(canonical.hostname) ||
		!loopbackHosts.has(incoming.hostname) ||
		incoming.port !== canonical.port ||
		incoming.hostname === canonical.hostname
	)
		return NextResponse.next();
	canonical.pathname = request.nextUrl.pathname;
	canonical.search = request.nextUrl.search;
	const response = NextResponse.redirect(canonical, 307);
	response.headers.set("Cache-Control", "no-store");
	response.headers.set("Referrer-Policy", "no-referrer");
	return response;
}

export const config = { matcher: "/:path*" };
