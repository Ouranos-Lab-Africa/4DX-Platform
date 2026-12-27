/** The site's own address, without a slash at the end. */
export function appUrl() {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_NEXTAUTH_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}
