"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";
import type { ComponentProps } from "react";
import { cn } from "./classes";

/** Group related panels with Radix tab selection and keyboard navigation. */
export function Tabs({
	className,
	...props
}: ComponentProps<typeof TabsPrimitive.Root>) {
	return (
		<TabsPrimitive.Root
			data-slot="tabs"
			className={cn("flex flex-col gap-4", className)}
			{...props}
		/>
	);
}

/** Display the tab triggers with a filled list or an underline for the selected tab. */
export function TabsList({
	className,
	variant = "default",
	...props
}: ComponentProps<typeof TabsPrimitive.List> & {
	variant?: "default" | "line";
}) {
	return (
		<TabsPrimitive.List
			data-slot="tabs-list"
			data-variant={variant}
			className={cn(
				"group/tabs-list inline-flex max-w-full flex-wrap items-center gap-1 text-muted-foreground",
				variant === "line"
					? "w-full border-b border-border"
					: "w-fit rounded-md bg-muted p-1",
				className,
			)}
			{...props}
		/>
	);
}

/** Select the panel with the corresponding value. */
export function TabsTrigger({
	className,
	...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
	return (
		<TabsPrimitive.Trigger
			data-slot="tabs-trigger"
			className={cn(
				"inline-flex min-h-8 items-center justify-center rounded-sm px-3 py-1 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm",
				"group-data-[variant=line]/tabs-list:-mb-px group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:border-b-2 group-data-[variant=line]/tabs-list:border-transparent group-data-[variant=line]/tabs-list:data-[state=active]:border-foreground group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:shadow-none",
				className,
			)}
			{...props}
		/>
	);
}

/** Render the panel for a matching tab value. */
export function TabsContent({
	className,
	...props
}: ComponentProps<typeof TabsPrimitive.Content>) {
	return (
		<TabsPrimitive.Content
			data-slot="tabs-content"
			className={cn(
				"min-w-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
				className,
			)}
			{...props}
		/>
	);
}
