import { Button } from "@saas-cook/ui";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ProjectCreationDialog } from "./project-creation-dialog";

function ProjectCreationExample({ busy }: { busy: boolean }) {
	const t = useTranslations("Projects");
	const [open, setOpen] = useState(false);
	return (
		<ProjectCreationDialog
			trigger={<Button>{t("newProject")}</Button>}
			open={open}
			busy={open && busy}
			onOpenChange={(next) => {
				if (!open || !busy) setOpen(next);
			}}
			onSave={async () => setOpen(false)}
		/>
	);
}

const meta = {
	title: "Dashboard/Project creation dialog",
	component: ProjectCreationExample,
	args: { busy: false },
} satisfies Meta<typeof ProjectCreationExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};
export const Saving: Story = { args: { busy: true } };
