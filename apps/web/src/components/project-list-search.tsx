"use client";

import { Input } from "@saas-cook/ui";
import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import "./project-list-controls.css";

/** Render the Projects search field with a decorative search icon. */
export function ProjectListSearch(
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
