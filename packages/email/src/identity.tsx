import {
	Body,
	Button,
	Container,
	Head,
	Heading,
	Html,
	Preview,
	Text,
} from "@react-email/components";
import { render } from "@react-email/render";
import { createElement } from "react";
import type { IdentityEmail } from "./delivery";

const copy = {
	en: {
		verification: "Verify your email address",
		reset: "Recover your account access",
		"password-reset": "Reset your password",
		"magic-link": "Confirm your sign-in",
		invite: "You have an organization invitation",
		transfer: "Accept organization ownership",
		"transfer-completed": "Organization ownership transferred",
		completed:
			"Ownership has transferred from {from} to {to}. Review the organization to see current access.",
		recovery: "Your account recovery",
		action: "Continue securely",
		body: "Open the secure link below to review and confirm this action. The link expires soon. If you did not request it, you can ignore this email.",
		passwordResetBody:
			"Open the secure link below to choose a new password. The link expires in five minutes and can be used once. You will still need your authenticator or a recovery code if multi-factor authentication is enabled. If you did not request this, ignore this email; your password will stay unchanged.",
	},
	es: {
		verification: "Verifica tu dirección de correo",
		reset: "Recupera el acceso a tu cuenta",
		"password-reset": "Restablece tu contraseña",
		"magic-link": "Confirma tu inicio de sesión",
		invite: "Tienes una invitación a una organización",
		transfer: "Acepta la propiedad de la organización",
		"transfer-completed": "Propiedad de la organización transferida",
		completed:
			"La propiedad se ha transferido de {from} a {to}. Revisa la organización para ver los accesos actuales.",
		recovery: "Recuperación de tu cuenta",
		action: "Continuar de forma segura",
		body: "Abre el enlace seguro para revisar y confirmar esta acción. El enlace caduca pronto. Si no lo has solicitado, puedes ignorar este correo.",
		passwordResetBody:
			"Abre el enlace seguro para elegir una contraseña nueva. El enlace caduca en cinco minutos y solo se puede usar una vez. Si tienes la autenticación multifactor activada, seguirás necesitando tu autenticador o un código de recuperación. Si no lo has solicitado, ignora este correo; tu contraseña no cambiará.",
	},
	fr: {
		verification: "Vérifiez votre adresse e-mail",
		reset: "Récupérez l’accès à votre compte",
		"password-reset": "Réinitialisez votre mot de passe",
		"magic-link": "Confirmez votre connexion",
		invite: "Vous avez reçu une invitation à rejoindre une organisation",
		transfer: "Acceptez le transfert de propriété de l’organisation",
		"transfer-completed": "Propriété de l’organisation transférée",
		completed:
			"La propriété est passée de {from} à {to}. Consultez l’organisation pour vérifier les accès actuels.",
		recovery: "Récupération de votre compte",
		action: "Continuer en toute sécurité",
		body: "Ouvrez le lien sécurisé ci-dessous pour vérifier et confirmer cette action. Le lien expire bientôt. Si vous n’avez rien demandé, vous pouvez ignorer cet e-mail.",
		passwordResetBody:
			"Ouvrez le lien sécurisé ci-dessous pour choisir un nouveau mot de passe. Le lien expire dans cinq minutes et ne peut être utilisé qu’une fois. Si l’authentification multifacteur est activée, vous aurez encore besoin de votre application d’authentification ou d’un code de récupération. Si vous n’avez rien demandé, ignorez cet e-mail. Votre mot de passe restera inchangé.",
	},
	de: {
		verification: "Bestätigen Sie Ihre E-Mail-Adresse",
		reset: "Stellen Sie Ihren Kontozugriff wieder her",
		"password-reset": "Setzen Sie Ihr Passwort zurück",
		"magic-link": "Bestätigen Sie Ihre Anmeldung",
		invite: "Sie wurden in eine Organisation eingeladen",
		transfer: "Übernehmen Sie die Inhaberschaft der Organisation",
		"transfer-completed": "Inhaberschaft der Organisation übertragen",
		completed:
			"Die Inhaberschaft wurde von {from} auf {to} übertragen. Öffnen Sie die Organisation, um die aktuellen Zugriffsrechte zu prüfen.",
		recovery: "Ihre Kontowiederherstellung",
		action: "Sicher fortfahren",
		body: "Öffnen Sie den sicheren Link unten, um diesen Vorgang zu prüfen und zu bestätigen. Der Link läuft in Kürze ab. Falls Sie ihn nicht angefordert haben, können Sie diese E-Mail ignorieren.",
		passwordResetBody:
			"Öffnen Sie den sicheren Link unten, um ein neues Passwort zu wählen. Der Link läuft nach fünf Minuten ab und kann nur einmal verwendet werden. Wenn die Mehr-Faktor-Authentifizierung aktiviert ist, benötigen Sie weiterhin Ihre Authenticator-App oder einen Wiederherstellungscode. Falls Sie das Zurücksetzen nicht angefordert haben, ignorieren Sie diese E-Mail. Ihr Passwort bleibt unverändert.",
	},
};
export async function renderIdentityEmail(input: IdentityEmail) {
	const content = copy[input.locale];
	const subject = content[input.kind];
	const body =
		input.kind === "transfer-completed" && input.transfer
			? content.completed
					.replace("{from}", input.transfer.fromEmail)
					.replace("{to}", input.transfer.toEmail)
			: input.kind === "password-reset"
				? content.passwordResetBody
				: content.body;
	// Explicit React elements support both automatic and classic JSX consumers of this workspace.
	const element = createElement(
		Html,
		{ lang: input.locale },
		createElement(Head),
		createElement(Preview, null, subject),
		createElement(
			Body,
			{
				style: {
					fontFamily: "Arial,sans-serif",
					color: "#142033",
					backgroundColor: "#f5f7fa",
				},
			},
			createElement(
				Container,
				{
					style: {
						backgroundColor: "#fff",
						maxWidth: "560px",
						margin: "40px auto",
						padding: "32px",
					},
				},
				createElement(Heading, null, subject),
				createElement(Text, null, body),
				createElement(Button, { href: input.url }, content.action),
			),
		),
	);
	return {
		subject,
		html: await render(element),
		text: await render(element, { plainText: true }),
	};
}
