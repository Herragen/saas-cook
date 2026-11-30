"use client";

import { type ChangeEvent, useCallback, useRef } from "react";

function suggestSlug(name: string, fallbackSuffix: string) {
	const slug = name
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-/, "")
		.slice(0, 63)
		.replace(/-$/, "");

	return slug.length === 1 ? `${slug}-${fallbackSuffix}` : slug;
}

/**
 * Suggest a URL slug from the name until the user edits the slug field.
 * @param fallbackSuffix - A lowercase suffix that makes single-character names valid slugs.
 * @param setSlug - Writes the suggested slug to the calling form.
 * @returns Change handlers for the name and slug fields, plus a reset handler for a fresh form.
 */
export function useSlugSuggestion(
	fallbackSuffix: "project" | "organization",
	setSlug: (slug: string) => void,
) {
	const edited = useRef(false);
	const reset = useCallback(() => {
		edited.current = false;
	}, []);

	return {
		onNameChange(event: ChangeEvent<HTMLInputElement>) {
			if (!edited.current)
				setSlug(suggestSlug(event.target.value, fallbackSuffix));
		},
		onSlugChange() {
			edited.current = true;
		},
		reset,
	};
}
