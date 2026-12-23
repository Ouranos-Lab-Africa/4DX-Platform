import { redirect } from "next/navigation";

/** Tasks sends anyone who isn't signed in to the sign-in page. */
export default function RootPage() {
  redirect("/dashboard");
}
