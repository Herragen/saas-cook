"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import type { ComponentProps } from "react";
import { cn } from "./classes";

const DropdownMenu = Menu.Root;
const DropdownMenuTrigger = Menu.Trigger;

/** Position and portal the menu beside its trigger. */
export function DropdownMenuContent({
	className,
	sideOffset = 4,
	...props
}: ComponentProps<typeof Menu.Content>) {
	return (
		<Menu.Portal>
			<Menu.Content
				data-slot="dropdown-menu-content"
				sideOffset={sideOffset}
				className={cn(
					"z-50 min-w-36 rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
					className,
				)}
				{...props}
			/>
		</Menu.Portal>
	);
}

/** Run an action when selected by pointer or keyboard. */
export function DropdownMenuItem({
	className,
	...props
}: ComponentProps<typeof Menu.Item>) {
	return (
		<Menu.Item
			data-slot="dropdown-menu-item"
			className={cn(
				"flex min-h-8 cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50",
				className,
			)}
			{...props}
		/>
	);
}

export { DropdownMenu, DropdownMenuTrigger };
