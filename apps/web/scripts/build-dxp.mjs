import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { bridgePath, runtimePath } from "../src/dxp/assets.mts";

const root = new URL("../../../", import.meta.url);
const web = new URL("../", import.meta.url);
const vendor = new URL("packages/visual-dxp/", root);
const banner = {
	js: "/*! Visual DXP © 2026 DLB Digital S.L.U. | License: /dxp/visual-dxp-license.txt */",
};
await Promise.all([
	build({
		entryPoints: [fileURLToPath(new URL("src/dxp/runtime-entry.ts", web))],
		outfile: fileURLToPath(new URL(`public${runtimePath}`, web)),
		bundle: true,
		minify: true,
		target: "es2022",
		legalComments: "inline",
		banner,
	}),
	build({
		entryPoints: [
			fileURLToPath(new URL("packages/visual-dxp/src/bridge.ts", root)),
		],
		outfile: fileURLToPath(new URL(`public${bridgePath}`, web)),
		bundle: true,
		minify: true,
		target: "es2022",
		legalComments: "inline",
		banner,
	}),
]);
const notices = await Promise.all(
	["COPYRIGHT", "LICENSE"].map((file) =>
		readFile(new URL(file, vendor), "utf8"),
	),
);
await writeFile(
	new URL("public/dxp/visual-dxp-license.txt", web),
	notices.join("\n"),
);
