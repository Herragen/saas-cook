"use client";

import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";
import { cn } from "./classes";

/**
 * Renders the shadcn divider with the shared border color.
 * @param props - Orientation, optional classes, and attributes such as aria-hidden for decorative dividers.
 * @returns A horizontal or vertical Base UI separator.
 */
export function Separator({
	className,
	...props
}: Omit<SeparatorPrimitive.Props, "className"> & { className?: string }) {
	return (
		<SeparatorPrimitive
			data-slot="separator"
			className={cn(
				"shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
				className,
			)}
			{...props}
		/>
	);
}
