"use client";

import { useState } from "react";
import Link from "next/link";
import { useRequestPasswordReset } from "@/lib/hooks";
import { AuthField, AuthFrame, AuthNote } from "@/lib/auth-frame";
import { PlainButton } from "@/lib/ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(true);
  const [resetUrl, setResetUrl] = useState("");
  const [error, setError] = useState("");
  const { requestPasswordReset, isLoading } = useRequestPasswordReset();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setResetUrl("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!emailPattern.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    try {
      const result = await requestPasswordReset({ email: normalizedEmail });
      setMessage(result?.message || "If that account exists, a reset link has been sent.");
      setResetUrl(result?.resetUrl || "");
      setSent(result?.success !== false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to request a password reset.");
    }
  };

  return (
    <AuthFrame title="Forgot your password?" subtitle="Type the email you sign in with. We'll send you a link to choose a new password." foot={<Link href="/login">Back to sign in</Link>}>
      {error && <AuthNote tone="bad">{error}</AuthNote>}
      {message && (
        <AuthNote tone={sent ? "good" : "plain"}>
          {message}
          {resetUrl && (
            <Link href={resetUrl} className="mt-2 block font-medium underline">
              Open local reset link
            </Link>
          )}
        </AuthNote>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <div className="auth-fields">
          <AuthField label="Email" type="email" placeholder="you@company.com" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value.toLowerCase())} aria-invalid={Boolean(error)} />
        </div>
        <PlainButton type="submit" loading={isLoading} className="auth-button">
          Send reset link
        </PlainButton>
      </form>
    </AuthFrame>
  );
}
