import { type ChildProcess, spawn } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { readServeEnv } from "@saas-cook/config/server";

const settings = readServeEnv();
const children: ChildProcess[] = [];
let stopping = false;
let result = 0;
let killTimer: NodeJS.Timeout | undefined;
const heartbeat =
	process.env.WORKER_HEARTBEAT_PATH ?? "/tmp/saas-cook-worker.json";
try {
	rmSync(heartbeat, { force: true });
} catch {
	process.stderr.write(
		"Application startup failed. Could not clear the worker heartbeat file. Check write access for WORKER_HEARTBEAT_PATH (defaults to /tmp/saas-cook-worker.json).\n",
	);
	process.exit(1);
}
function stop(code: number) {
	if (stopping) return;
	stopping = true;
	result = code;
	for (const child of children) child.kill("SIGTERM");
	killTimer = setTimeout(() => {
		for (const child of children)
			if (child.exitCode === null) child.kill("SIGKILL");
		process.exit(1);
	}, 15_000);
}
const webEnv: NodeJS.ProcessEnv = {
	...process.env,
	IDENTITY_DATABASE_URL: settings.IDENTITY_DATABASE_URL,
};
delete webEnv.WORKER_DATABASE_URL;
delete webEnv.SMTP_USERNAME;
delete webEnv.SMTP_PASSWORD;
const workerEnv: NodeJS.ProcessEnv = {
	...process.env,
	WORKER_DATABASE_URL: settings.WORKER_DATABASE_URL,
};
delete workerEnv.DATABASE_URL;
delete workerEnv.IDENTITY_DATABASE_URL;
delete workerEnv.AUTH_INGRESS_SECRET;
for (const [name, script, env] of [
	["web", "/app/apps/web/server.js", webEnv],
	["worker", "/app/dist/worker.mjs", workerEnv],
] as const) {
	const child = spawn(process.execPath, [script], { stdio: "inherit", env });
	children.push(child);
	child.once("error", () => {
		process.stderr.write(`Could not start the ${name} process.\n`);
		stop(1);
	});
	child.once("exit", (code, signal) => {
		if (!stopping) {
			process.stderr.write(
				`The ${name} process exited unexpectedly (${signal ?? `exit code ${code}`}).\n`,
			);
			stop(1);
		}
		if (
			children.every(
				(process) => process.exitCode !== null || process.signalCode !== null,
			)
		) {
			clearTimeout(killTimer);
			process.exit(result);
		}
	});
	try {
		writeFileSync(`/tmp/saas-cook-${name}.pid`, String(child.pid));
	} catch {
		process.stderr.write(
			`Application startup failed. Could not write the ${name} PID file. Check write access to /tmp.\n`,
		);
		stop(1);
		break;
	}
}
process.once("SIGTERM", () => stop(0));
process.once("SIGINT", () => stop(0));
