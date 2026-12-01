"use client";

import { Input } from "@saas-cook/ui";
import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import "./project-list-controls.css";

/**
 * Renders a dashboard list search input with a decorative icon.
 * @param props - The input label, value and change handler supplied by the caller.
 * @returns A search input styled for dashboard list toolbars.
 */
export function DashboardListSearch(
	props: Omit<ComponentProps<"input">, "type" | "className">,
) {
	return (
		<div className="project-list-search">
			<Search
				aria-hidden="true"
				className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground"
			/>
			<Input {...props} type="search" className="ps-9" />
		</div>
	);
}
