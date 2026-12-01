"use client";

import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Input,
	Separator,
} from "@saas-cook/ui";
import {
	ChevronRight,
	KeyRound,
	LoaderCircle,
	LockKeyhole,
	type LucideIcon,
	Mail,
	ShieldCheck,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { identityClient } from "../lib/identity-client";
import { IdentityRequestError, identityRequest } from "../lib/identity-request";

type Requirement = "identity" | "mfa" | "passkey" | "authenticator";

function VerificationMethod({
	icon: Icon,
	label,
	disabled,
	onClick,
}: {
	icon: LucideIcon;
	label: string;
	disabled: boolean;
	onClick: () => void;
}) {
	return (
		<Button
			className="w-full justify-start gap-3 bg-transparent px-3 text-start"
			variant="secondary"
			disabled={disabled}
			onClick={onClick}
		>
			<Icon
				aria-hidden="true"
				className="size-4 shrink-0 text-muted-foreground"
			/>
			<span className="flex-1">{label}</span>
			<ChevronRight
				aria-hidden="true"
				className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
			/>
		</Button>
	);
}

/**
 * Runs the selected identity challenge in a modal and returns control to the pending form.
 * @param props - Required assurance, original action to refocus, and callbacks for cancel or verification. Authenticator setup can complete inside the dialog using the same password entry when the provider requires it.
 * @returns A keyboard-accessible dialog, or nothing when no challenge is pending.
 * Callers must submit protected operations through their normal server-side checks.
 */
export function ReauthenticationDialog({
	requirement,
	returnFocus,
	finishAuthenticatorSetup,
	onCancel,
	onVerified,
}: {
	requirement: Requirement | null;
	returnFocus?: HTMLElement | null;
	finishAuthenticatorSetup?: (confirmedPassword?: string) => Promise<void>;
	onCancel: () => void;
	onVerified: () => void;
}) {
	const { data, isPending, refetch } = identityClient.useSession();
	const t = useTranslations("FeatureUi.reauthentication");
	const locale = useLocale();
	const input = useId();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [emailSent, setEmailSent] = useState(false);
	const [recovery, setRecovery] = useState(false);
	const [password, setPassword] = useState(false);
	const emailStarted = useRef<{ sessionId: string; userId: string }>(null);
	const authenticated = data?.session as { mfa?: boolean } | undefined;
	const showIdentity = requirement === "identity";
	const showFactor = requirement !== "passkey" && data?.user.twoFactorEnabled;
	const showPassword = password && showIdentity && !showFactor;
	const showIdentityMethods =
		showIdentity && data && !data.user.twoFactorEnabled && !authenticated?.mfa;
	const formId = `${input}-verification`;

	const passwordInput = useRef<HTMLInputElement>(null);
	const codeInput = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (showPassword) passwordInput.current?.focus();
	}, [showPassword]);

	function close(verified: boolean) {
		setError("");
		setEmailSent(false);
		setRecovery(false);
		setPassword(false);
		emailStarted.current = null;
		if (verified) onVerified();
		else onCancel();
	}

	async function verify(
		work: () => Promise<unknown>,
		{
			emailOnly = false,
			confirmedPassword,
		}: {
			emailOnly?: boolean;
			confirmedPassword?: string;
		} = {},
	) {
		if (busy || !data) return;
		setBusy(true);
		setError("");
		try {
			await work();
			if (!emailOnly) {
				await finishAuthenticatorSetup?.(confirmedPassword);
				await refetch();
				close(true);
			}
		} catch (failure) {
			const status = (failure as { status?: number }).status;
			const session =
				status === 401
					? await identityClient.getSession().catch(() => null)
					: null;
			const expired =
				session &&
				!session.data &&
				(!session.error || session.error.status === 401);
			setError(
				t(status === 429 ? "rateLimited" : expired ? "expired" : "failed"),
			);
		} finally {
			setBusy(false);
		}
	}

	function submit(event: FormEvent<HTMLFormElement>, path: string) {
		event.preventDefault();
		const form = event.currentTarget;
		const values = Object.fromEntries(new FormData(form));
		form.reset();
		void verify(() => identityRequest(path, values), {
			confirmedPassword:
				typeof values.password === "string" ? values.password : undefined,
		});
	}

	function sendEmail() {
		if (!data) return;
		void verify(
			async () => {
				emailStarted.current = {
					sessionId: data.session.id,
					userId: data.user.id,
				};
				await identityRequest("sign-in/magic-link", {
					email: data.user.email,
					locale,
				});
				setEmailSent(true);
			},
			{ emailOnly: true },
		);
	}

	function continueAfterEmail() {
		void verify(async () => {
			const started = emailStarted.current;
			const current = (await identityClient.getSession()).data;
			if (
				!started ||
				current?.user.id !== started.userId ||
				current.session.id === started.sessionId
			)
				throw new IdentityRequestError(400);
		});
	}

	return (
		<Dialog
			open={requirement !== null}
			onOpenChange={(open) => {
				if (!open && !busy) close(false);
			}}
		>
			<DialogContent
				className="p-0! sm:max-w-md"
				showCloseButton={false}
				onInteractOutside={(event) => event.preventDefault()}
				onCloseAutoFocus={(event) => {
					if (returnFocus?.isConnected) {
						event.preventDefault();
						returnFocus.focus();
					}
				}}
			>
				<div className="space-y-5 p-5 pb-7 sm:p-6 sm:pb-8">
					<DialogHeader className="text-start">
						<div className="mb-1 flex size-10 items-center justify-center rounded-md border bg-[light-dark(var(--accent),var(--muted))] text-foreground">
							<ShieldCheck aria-hidden="true" className="size-5" />
						</div>
						<DialogTitle className="leading-tight tracking-tight">
							{t("title")}
						</DialogTitle>
						<DialogDescription className="leading-relaxed">
							{t(
								requirement === "passkey"
									? "passkeyRequired"
									: showIdentity
										? "identityRequired"
										: "mfaRequired",
							)}
						</DialogDescription>
					</DialogHeader>
					{showFactor && (
						<form
							id={formId}
							aria-busy={busy}
							className="grid gap-2"
							onSubmit={(event) =>
								submit(
									event,
									recovery
										? "two-factor/verify-backup-code"
										: "two-factor/verify-totp",
								)
							}
						>
							<label className="text-sm font-medium" htmlFor={input}>
								{t(recovery ? "recoveryCode" : "code")}
							</label>
							<Input
								key={String(recovery)}
								ref={codeInput}
								id={input}
								name="code"
								required
								disabled={busy}
								autoComplete={recovery ? "off" : "one-time-code"}
								inputMode={recovery ? "text" : "numeric"}
							/>
							<Button
								disabled={busy}
								variant="link"
								size="plain"
								className="justify-self-start text-start"
								onClick={() => {
									setRecovery(!recovery);
									requestAnimationFrame(() => codeInput.current?.focus());
								}}
							>
								{t(recovery ? "useAuthenticator" : "useRecovery")}
							</Button>
						</form>
					)}
					{showPassword && (
						<form
							id={formId}
							aria-busy={busy}
							className="grid gap-2"
							onSubmit={(event) => submit(event, "reauthenticate/password")}
						>
							<label
								className="text-sm font-medium"
								htmlFor={`${input}-password`}
							>
								{t("password")}
							</label>
							<Input
								id={`${input}-password`}
								ref={passwordInput}
								name="password"
								type="password"
								autoComplete="current-password"
								required
								disabled={busy}
							/>
						</form>
					)}
					{requirement !== "authenticator" && (
						<div className="grid gap-2">
							<VerificationMethod
								icon={KeyRound}
								label={t("passkey")}
								disabled={busy || !data}
								onClick={() =>
									void verify(async () => {
										const result = await identityClient.signIn.passkey({
											fetchOptions: {
												headers: { "x-saas-cook-reauthenticate": "1" },
											},
										});
										if (result.error)
											throw new IdentityRequestError(result.error.status);
									})
								}
							/>
							{showIdentityMethods && (
								<>
									{!showPassword && (
										<VerificationMethod
											icon={LockKeyhole}
											label={t("usePassword")}
											disabled={busy}
											onClick={() => setPassword(true)}
										/>
									)}
									<VerificationMethod
										icon={Mail}
										label={t(emailSent ? "emailContinue" : "email")}
										disabled={busy}
										onClick={emailSent ? continueAfterEmail : sendEmail}
									/>
								</>
							)}
						</div>
					)}
					{emailSent && (
						<p
							role="status"
							className="rounded-md border bg-muted px-3 py-2 text-sm leading-relaxed text-muted-foreground"
						>
							{t("emailSent")}
						</p>
					)}
					{busy && (
						<p
							role="status"
							className="flex items-center gap-2 text-sm text-muted-foreground"
						>
							<LoaderCircle
								aria-hidden="true"
								className="size-4 shrink-0 motion-safe:animate-spin"
							/>
							{t("working")}
						</p>
					)}
					{(error || (!data && !isPending)) && (
						<p
							role="alert"
							className="rounded-md border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm leading-relaxed text-destructive"
						>
							{error || t("expired")}
						</p>
					)}
					{requirement === "authenticator" && !showFactor && (
						<p
							role="status"
							className="text-sm leading-relaxed text-muted-foreground"
						>
							{t("authenticatorUnavailable")}
						</p>
					)}
				</div>
				<div className="mx-7 sm:mx-8">
					<Separator aria-hidden="true" />
				</div>
				<DialogFooter className="flex-row flex-wrap justify-end px-5 pt-5 pb-3 sm:px-6">
					<Button
						variant="secondary"
						disabled={busy}
						onClick={() => close(false)}
					>
						{t("cancel")}
					</Button>
					{(showFactor || showPassword) && (
						<Button disabled={busy} type="submit" form={formId}>
							{t("verify")}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
