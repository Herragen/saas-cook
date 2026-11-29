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
import type { Locale } from "@saas-cook/api-contracts/inputs/common";
import { createElement as h } from "react";

const copy = {
	en: {
		subject: "Your data job has finished",
		body: "Open the application to review the result with your current access.",
		action: "View jobs",
		unsubscribe: "Unsubscribe from optional email",
	},
	es: {
		subject: "Tu tarea de datos ha terminado",
		body: "Abre la aplicación para comprobar el resultado con tu acceso actual.",
		action: "Ver tareas",
		unsubscribe: "Desactivar correos opcionales",
	},
	fr: {
		subject: "Votre traitement de données est terminé",
		body: "Ouvrez l’application pour consulter le résultat avec vos droits actuels.",
		action: "Voir les traitements",
		unsubscribe: "Se désabonner des e-mails facultatifs",
	},
	de: {
		subject: "Ihr Datenauftrag wurde abgeschlossen",
		body: "Öffnen Sie die Anwendung, um das Ergebnis mit Ihren aktuellen Zugriffsrechten einzusehen.",
		action: "Aufträge anzeigen",
		unsubscribe: "Optionale E-Mails abbestellen",
	},
};

/**
 * Renders an optional job notification and its unsubscribe link in the saved locale.
 * @param input - Delivery locale, job destination and scoped unsubscribe URL.
 * @returns The localized subject and both rendered email formats.
 */
export async function renderOptionalEmail(input: {
	locale: Locale;
	url: string;
	unsubscribeUrl: string;
}) {
	const { subject, body, action, unsubscribe } = copy[input.locale];
	const element = h(
		Html,
		{ lang: input.locale },
		h(Head),
		h(Preview, null, subject),
		h(
			Body,
			{ style: { fontFamily: "Arial,sans-serif" } },
			h(
				Container,
				{ style: { maxWidth: "560px", padding: "32px" } },
				h(Heading, null, subject),
				h(Text, null, body),
				h(Button, { href: input.url }, action),
				h(Text, null, h("a", { href: input.unsubscribeUrl }, unsubscribe)),
			),
		),
	);
	return {
		subject,
		html: await render(element),
		text: await render(element, { plainText: true }),
	};
}
