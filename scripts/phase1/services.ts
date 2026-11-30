import { spawnSync } from "node:child_process";

const mode = process.argv[2];
if (mode !== "up" && mode !== "down")
	throw new Error("Use services up or down");
const backend = process.env.AUTHORIZATION_BACKEND ?? "rbac";
if (!["rbac", "openfga"].includes(backend))
	throw new Error("Unsupported authorization backend");
const openfga =
	mode === "down" ||
	backend === "openfga" ||
	process.env.COMPOSE_PROFILES?.split(",").includes("openfga");
const override = process.env.SERVICES_COMPOSE_OVERRIDE;
const result = spawnSync(
	"docker",
	[
		"compose",
		"-f",
		"infra/compose.yaml",
		...(override ? ["-f", override] : []),
		...(openfga ? ["--profile", "openfga"] : []),
		mode,
		...(mode === "up" ? ["-d", "--wait"] : []),
	],
	{ stdio: "inherit" },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
if (mode === "up") await import("./services-ready");
