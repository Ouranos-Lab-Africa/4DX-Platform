"use client";

import { useState } from "react";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useResetPassword } from "@/lib/hooks";
import { AuthField, AuthFrame, AuthNote } from "@/lib/auth-frame";
import { PlainButton } from "@/lib/ui";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const { resetPassword, isLoading } = useResetPassword();

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!token) {
      setError("This reset link is missing a token.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      await resetPassword({ token, password });
      setDone(true);
      window.setTimeout(() => router.push("/login"), 1400);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reset password.");
    }
  };

  return (
    <AuthFrame title="Choose a new password" subtitle="Use at least 8 characters" foot={<Link href="/login">Back to sign in</Link>}>
      {error && <AuthNote tone="bad">{error}</AuthNote>}
      {done && <AuthNote tone="good">Password updated. Sending you back to sign in.</AuthNote>}
      <form onSubmit={handleSubmit} noValidate>
        <div className="auth-fields">
          <AuthField label="New password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          <AuthField label="New password again" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
        </div>
        <PlainButton type="submit" loading={isLoading} disabled={done} className="auth-button">
          Update password
        </PlainButton>
      </form>
    </AuthFrame>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthFrame title="Choose a new password" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
