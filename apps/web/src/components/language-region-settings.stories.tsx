import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { LanguageRegionForm } from "./language-region-settings";

const meta = {
	title: "Dashboard/Language and region",
	component: LanguageRegionForm,
	args: {
		language: "en",
		timeZone: "UTC",
		expectedVersion: 0,
		onSave: fn(async () => undefined),
	},
	parameters: { layout: "padded" },
} satisfies Meta<typeof LanguageRegionForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaults: Story = {};
export const SavedPreferences: Story = {
	args: { language: "es", timeZone: "Europe/Madrid", expectedVersion: 1 },
	globals: { locale: "es" },
};
