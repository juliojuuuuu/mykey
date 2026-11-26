/**
 * Envoi d'e-mails (serveur uniquement), via l'API HTTPS de Brevo : aucune dépendance (fetch).
 * Variables (sur le serveur, dans .env) : BREVO_API_KEY (clé « API », pas la clé SMTP), MAIL_FROM (adresse d'expéditeur
 * vérifiée dans Brevo), MAIL_FROM_NAME (facultatif). Sans elles, rien n'est envoyé (mailConfigured() = faux).
 */
export interface Mail { to: string; subject: string; text: string }

let override: ((m: Mail) => Promise<void>) | null = null;
/** Pour les tests : remplace l'envoi réel. `null` rétablit l'envoi réel. */
export const setMailer = (fn: ((m: Mail) => Promise<void>) | null) => { override = fn; };

export const mailConfigured = () => !!override || !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);

export async function sendMail(m: Mail): Promise<void> {
  if (override) return override(m);
  const key = process.env.BREVO_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from) throw new Error("e-mail non configuré (BREVO_API_KEY / MAIL_FROM)");
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: process.env.MAIL_FROM_NAME || "MyKey", email: from }, to: [{ email: m.to }], subject: m.subject, textContent: m.text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Brevo a refusé l'envoi (HTTP ${r.status}) : ${(await r.text()).slice(0, 200)}`);
}
