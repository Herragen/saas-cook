"use client";

import { productLogoPath } from "@saas-cook/config/client";
import { Button } from "@saas-cook/ui";
import { type Locale, localeNames, locales } from "../i18n/locales";
import Image from "next/image";
import { type ComponentProps, type ReactNode, useContext } from "react";
import { AppName } from "./app-brand";
import "./auth-ui.css";

export function AuthFrame({
	locale,
	children,
	showLocaleSwitch = false,
	localeMode = "password",
}: {
	locale: Locale;
	children: ReactNode;
	showLocaleSwitch?: boolean;
	localeMode?: "password" | "register" | "link" | "reset" | "recover";
}) {
	const name = useContext(AppName);
	return (
		<div className="auth-page" lang={locale}>
			<div className="auth-tools">
				{showLocaleSwitch &&
					locales
						.filter((language) => language !== locale)
						.map((language) => (
							<a
								key={language}
								className="auth-link"
								href={`/${language}/account${localeMode === "password" ? "" : `?mode=${localeMode}`}`}
								lang={language}
							>
								{localeNames[language]}
							</a>
						))}
			</div>
			<main className="auth-main">
				<div className="auth-panel">
					<div className="auth-brand">
						<span className="auth-mark">
							<Image src={productLogoPath} width={22} height={29} alt="" />
						</span>
						<span>{name}</span>
					</div>
					{children}
				</div>
			</main>
		</div>
	);
}

export function AuthHeader({
	title,
	description,
}: {
	title: string;
	description: string;
}) {
	return (
		<header className="auth-heading">
			<h1>{title}</h1>
			<p>{description}</p>
		</header>
	);
}

export function AuthNotice({
	kind,
	children,
	id,
}: {
	kind: "error" | "success";
	children: ReactNode;
	id?: string;
}) {
	return (
		<div
			id={id}
			className={`auth-notice ${kind === "error" ? "auth-error" : "auth-success"}`}
			role={kind === "error" ? "alert" : "status"}
			aria-atomic="true"
		>
			{children}
		</div>
	);
}

export function AuthSubmit({
	busy,
	pendingLabel,
	children,
	disabled,
	...props
}: ComponentProps<"button"> & { busy: boolean; pendingLabel: string }) {
	return (
		<Button
			{...props}
			type={props.type ?? "submit"}
			disabled={disabled || busy}
			className="auth-primary"
			aria-busy={busy}
		>
			{busy && <span className="auth-spinner" aria-hidden="true" />}
			<span aria-live="polite" aria-atomic="true">
				{busy ? pendingLabel : children}
			</span>
		</Button>
	);
}
