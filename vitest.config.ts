import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		reporters: ["default", "junit"],
		outputFile: {
			junit: process.env.VITEST_REPORT ?? "artifacts/vitest/results.xml",
		},
		projects: [
			{
				test: {
					name: "unit",
					include: [
						"apps/**/*.test.{ts,tsx}",
						"packages/*/src/**/*.test.{ts,tsx}",
						"scripts/phase1/**/*.test.ts",
						"scripts/phase3/**/*.test.ts",
						"scripts/phase4/**/*.test.ts",
					],
					exclude: ["**/*.integration.test.{ts,tsx}", "**/node_modules/**"],
				},
			},
			{
				test: {
					name: "integration",
					include: [
						"apps/**/*.integration.test.{ts,tsx}",
						"packages/*/src/**/*.integration.test.{ts,tsx}",
					],
					// Exercise the default dashboard surface regardless of local app settings.
					env: {
						DASHBOARD_SEARCH_ENABLED: "true",
						DASHBOARD_CUSTOMERS_ENABLED: "true",
						DASHBOARD_BILLING_ENABLED: "true",
						DASHBOARD_API_KEYS_ENABLED: "true",
						DASHBOARD_DATA_ENABLED: "true",
					},
					testTimeout: 30_000,
					hookTimeout: 60_000,
					fileParallelism: false,
				},
			},
		],
	},
});
