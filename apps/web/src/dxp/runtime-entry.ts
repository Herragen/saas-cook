import { createRuntime } from "visual-dxp/runtime";
import type { Workflow } from "visual-dxp/workflow";

/** Adapt the upstream runtime to the installed website script. */
Object.defineProperty(window, "SaasCookVisualDXP", {
	value: {
		start(workflow: Workflow) {
			const runtime = createRuntime(workflow);
			runtime.start();
			return runtime;
		},
	},
});
