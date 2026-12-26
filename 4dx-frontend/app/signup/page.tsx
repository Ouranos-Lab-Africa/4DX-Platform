"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc";
import Link from "next/link";
import { AuthField, AuthFrame, AuthNote } from "@/lib/auth-frame";
import { PlainButton } from "@/lib/ui";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token"));
  }, []);

  const inviteQuery = trpc.invites.validate.useQuery(
    { token: token ?? "" },
    {
      enabled: !!token,
      retry: false,
      staleTime: 0,
    },
  );

  useEffect(() => {
    if (inviteQuery.data?.email) {
      setEmail(inviteQuery.data.email);
    }
  }, [inviteQuery.data?.email]);

  const signupMutation = trpc.auth.signup.useMutation({
    onSuccess: () => {
      router.push("/login?registered=true");
    },
    onError: (err) => {
      setError(err.message || "Unable to create account. Please try again.");
      setLoading(false);
    },
  });

  const signIn = (
    <>
      Already have an account? <Link href="/login">Sign in</Link>
    </>
  );

  if (!token) {
    return <AuthFrame title="You need an invite to sign up" subtitle="Ask your Admin to add you, or to send you an invite link." foot={signIn} />;
  }

  const handleSignup = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    if (!token) {
      setError("Signup is invite-only. Use the invite link from your admin.");
      return;
    }

    if (!name || !email || !password || !confirm) {
      setError("Please fill in all fields.");
      return;
    }

    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (inviteQuery.isLoading) {
      setError("Validating your invite. Please wait.");
      return;
    }

    if (inviteQuery.error) {
      setError("Invite token is invalid or expired.");
      return;
    }

    setLoading(true);
    signupMutation.mutate({ name, email: email.toLowerCase(), password, token });
  };

  return (
    <AuthFrame title="Create your account" subtitle="You were invited to join your team on 4DX" foot={signIn}>
      {error && <AuthNote tone="bad">{error}</AuthNote>}
      <form onSubmit={handleSignup} noValidate>
        <div className="auth-fields">
          <AuthField label="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          <AuthField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.toLowerCase())} />
          <AuthField label="Password" type="password" placeholder="8 characters or more" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <AuthField label="Password again" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        <PlainButton className="auth-button" type="submit" loading={loading}>
          Create account
        </PlainButton>
      </form>
    </AuthFrame>
  );
}
