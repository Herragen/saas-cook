"use client";

import {
	Combobox as ComboboxPrimitive,
	type ComboboxRootProps,
} from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "./button";
import { Input } from "./input";

type ChoiceProps = Pick<
	ComboboxRootProps<string>,
	"items" | "value" | "onValueChange" | "itemToStringLabel" | "filter"
>;
type InputProps = Pick<
	ComponentProps<"input">,
	"id" | "placeholder" | "aria-invalid" | "aria-describedby" | "onBlur" | "ref"
>;

/**
 * Renders a shadcn-style inline combobox backed by Base UI.
 * @param props - Choices, selected value, option labels, and accessible input and popup text.
 * @returns An autocomplete input that submits only a selected option.
 */
export function Combobox({
	items,
	value,
	onValueChange,
	itemToStringLabel,
	filter,
	disabled,
	triggerLabel,
	emptyMessage,
	...inputProps
}: ChoiceProps &
	InputProps & {
		disabled?: boolean;
		triggerLabel: string;
		emptyMessage: string;
	}) {
	return (
		<ComboboxPrimitive.Root
			items={items}
			value={value}
			onValueChange={onValueChange}
			itemToStringLabel={itemToStringLabel}
			filter={filter}
			autoHighlight
			disabled={disabled}
		>
			<ComboboxPrimitive.InputGroup className="relative w-full">
				<ComboboxPrimitive.Input
					{...inputProps}
					autoComplete="off"
					render={<Input className="pe-10" />}
				/>
				<ComboboxPrimitive.Trigger
					aria-label={triggerLabel}
					render={
						<Button
							variant="ghost"
							size="plain"
							className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground"
						/>
					}
				>
					<ChevronDown aria-hidden="true" className="size-4" />
				</ComboboxPrimitive.Trigger>
			</ComboboxPrimitive.InputGroup>
			<ComboboxPrimitive.Portal>
				<ComboboxPrimitive.Positioner className="z-50" sideOffset={6}>
					<ComboboxPrimitive.Popup className="w-(--anchor-width) max-w-(--available-width) overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-(--elevation-overlay)">
						<ComboboxPrimitive.Empty className="px-3 py-2 text-sm text-muted-foreground empty:py-0">
							{emptyMessage}
						</ComboboxPrimitive.Empty>
						<ComboboxPrimitive.List className="max-h-[min(16rem,var(--available-height))] overflow-y-auto p-1 empty:p-0">
							{(item: string) => (
								<ComboboxPrimitive.Item
									key={item}
									value={item}
									className="relative cursor-default rounded-sm px-2 py-1.5 pe-8 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
								>
									{itemToStringLabel?.(item) ?? item}
									<ComboboxPrimitive.ItemIndicator className="absolute end-2 top-1/2 -translate-y-1/2">
										<Check aria-hidden="true" className="size-4" />
									</ComboboxPrimitive.ItemIndicator>
								</ComboboxPrimitive.Item>
							)}
						</ComboboxPrimitive.List>
					</ComboboxPrimitive.Popup>
				</ComboboxPrimitive.Positioner>
			</ComboboxPrimitive.Portal>
		</ComboboxPrimitive.Root>
	);
}
