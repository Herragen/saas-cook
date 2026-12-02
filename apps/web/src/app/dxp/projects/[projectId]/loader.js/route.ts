import { applicationRuntime } from "@saas-cook/api/runtime";
import { publicId } from "@saas-cook/api-contracts/inputs/common";
import { websiteOriginHostname } from "@saas-cook/api-contracts/inputs/project-pages";

export const dynamic = "force-dynamic";

/** Serve a stable Project script with a fresh decision for the embedding site. */
export async function GET(
	request: Request,
	context: { params: Promise<{ projectId: string }> },
) {
	const id = publicId.safeParse((await context.params).projectId);
	if (!id.success) return new Response(null, { status: 404 });
	const hostname = websiteOriginHostname(request.headers.get("origin"));
	let allowed: string | null = null;
	let available = true;
	if (hostname) {
		try {
			if (await applicationRuntime().websiteDelivery(id.data, hostname, null))
				allowed = hostname;
		} catch {
			available = false;
		}
	}
	const body = `(() => {
  "use strict";
  const script = document.currentScript;
  const site = window.location;
  if (window.origin === "null") return;
  const advice = "[Visual DXP] Add " + site.hostname + " to this Project’s domains in Project settings.";
  if (!["http:", "https:"].includes(site.protocol) || site.port) {
    console.error("[Visual DXP] Use HTTP on port 80 or HTTPS on port 443.");
    return;
  }
  if (${!available}) {
    console.error("[Visual DXP] Website delivery is unavailable. Check the deployment and try again.");
    return;
  }
  if (${hostname === null}) {
    console.error("[Visual DXP] Use crossorigin=anonymous on the Project loader and serve the site over HTTP or HTTPS.");
    return;
  }
  if (site.hostname.toLowerCase().replace(/\\.$/, "") !== ${JSON.stringify(allowed)}) {
    console.error(advice);
    return;
  }
  if (!window.SaasCookVisualDXP) {
    console.error("[Visual DXP] Load the shared runtime script before this Project loader.");
    return;
  }
  const endpoint = new URL("/api/dxp/projects/${id.data}/workflow", script.src);
  endpoint.searchParams.set("path", site.pathname);
  fetch(endpoint, { credentials: "omit", cache: "no-store", redirect: "error" })
    .then(async (response) => {
      if (response.status === 204) return;
      if (response.status === 403) return console.error(advice);
      if (!response.ok) throw new Error("Delivery returned HTTP " + response.status);
      const workflow = await response.json();
      window.SaasCookVisualDXP.start(workflow);
    })
    .catch(() => console.error("[Visual DXP] Could not load the experience. Check the installation URL, network and CSP connect-src."));
})();`;
	return new Response(body, {
		headers: {
			"Content-Type": "text/javascript; charset=utf-8",
			"Cache-Control": "no-store",
			"Access-Control-Allow-Origin": "*",
			Vary: "Origin",
		},
	});
}
