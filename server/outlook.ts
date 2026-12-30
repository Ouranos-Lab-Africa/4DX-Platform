import type { MailProvider } from "./mailbox";

// Only tests change these.
const LOGIN = process.env.MICROSOFT_LOGIN_URL || "https://login.microsoftonline.com";
const GRAPH = process.env.MICROSOFT_GRAPH_URL || "https://graph.microsoft.com/v1.0";

/** The one Microsoft app sends the emails and runs "Sign in with Outlook". */
export function microsoftApp() {
  const clientId = process.env.MICROSOFT_CLIENT_ID || process.env.AZURE_AD_CLIENT_ID;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || process.env.AZURE_AD_CLIENT_SECRET;
  const tenantId = process.env.MICROSOFT_TENANT_ID || process.env.AZURE_AD_TENANT_ID;
  return clientId && clientSecret && tenantId ? { clientId, clientSecret, tenantId } : null;
}
const tenant = () => microsoftApp()?.tenantId;

/** The company's own mailbox. */
export const outlook: MailProvider = {
  name: "Outlook",
  app: microsoftApp,
  scope: "offline_access User.Read Mail.Send",
  loginUrl: () => `${LOGIN}/${tenant()}/oauth2/v2.0/authorize`,
  loginExtras: { response_mode: "query", prompt: "select_account" },
  tokenUrl: () => `${LOGIN}/${tenant()}/oauth2/v2.0/token`,
  whoUrl: `${GRAPH}/me?$select=mail,userPrincipalName`,
  emailOf: (me) => me.mail || me.userPrincipalName,
  letter: ({ to, subject, html }) => ({
    url: `${GRAPH}/me/sendMail`,
    body: { message: { subject, body: { contentType: "HTML", content: html }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: true },
  }),
};
