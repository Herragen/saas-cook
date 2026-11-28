"use client";

import { defaultAppName } from "@saas-cook/config/client";
import { createContext, type ReactNode } from "react";

export const AppName = createContext(defaultAppName);

/**
 * Makes the validated public app name available to customer branding components.
 * @param props - The display name and subtree that will show it.
 * @returns The subtree with access to the configured app name.
 */
export function AppBrand({
	name,
	children,
}: {
	name: string;
	children: ReactNode;
}) {
	return <AppName.Provider value={name}>{children}</AppName.Provider>;
}
