"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { AuthField, AuthFrame, AuthNote } from "@/lib/auth-frame";
import { PlainButton } from "@/lib/ui";
import { forget } from "@/lib/offline/sync";

const WHY = {
  expired: "You were signed out because it's been a while. Sign in to carry on. Nothing is lost.",
  off: "Your account has been switched off. Ask your Admin if that's a mistake.",
};

async function fetchCsrfToken() {
  const response = await fetch("/api/auth/csrf", {
    cache: "no-store",
    credentials: "same-origin",
  });

  if (!response.ok) {
    throw new Error(`Unable to reach authentication service (${response.status}).`);
  }

  const data = await response.json();
  if (!data?.csrfToken) {
    throw new Error("Unable to start the login session.");
  }

  return data.csrfToken;
}

async function fetchCurrentSession() {
  const response = await fetch("/api/auth/session", {
    cache: "no-store",
    credentials: "same-origin",
  });

  if (!response.ok) {
    throw new Error(`Unable to verify session (${response.status}).`);
  }

  return response.json();
}

function getLoginFailureMessage(result, status) {
  if (result?.url?.includes("TooManyAttempts")) {
    return "Too many wrong attempts. Wait 15 minutes and try again, or ask an Admin to set a new password.";
  }
  if (result?.url?.includes("SwitchedOff")) return WHY.off;
  if (status === 401 || result?.url?.includes("error=CredentialsSignin")) {
    return "The email or password you entered is incorrect.";
  }

  if (status === 429) {
    return "Too many login attempts. Wait a few minutes and try again.";
  }

  if (result?.url?.includes("csrf=true")) {
    return "Your login session expired. Refresh the page and try again.";
  }

  return "We could not sign you in right now. Please try again.";
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [why, setWhy] = useState("");
  const [loading, setLoading] = useState(false);
  const [inside, setInside] = useState(false);
  const [outlookEnabled, setOutlookEnabled] = useState(false);
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams(window.location.search);
    setWhy(WHY[query.get("why")] ?? "");

    async function loadProviders() {
      try {
        const response = await fetch("/api/auth/providers", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const providers = response.ok ? await response.json() : {};
        if (!cancelled) {
          setOutlookEnabled(Boolean(providers?.["azure-ad"]));
        }
      } catch {
        if (!cancelled) setOutlookEnabled(false);
      }
    }

    loadProviders();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignIn = async (event) => {
    event.preventDefault();
    if (loading) return;
    setError("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!emailPattern.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    if (!password) {
      setError("Enter your password.");
      return;
    }

    setLoading(true);

    try {
      const csrfToken = await fetchCsrfToken();
      const response = await fetch("/api/auth/callback/credentials", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          csrfToken,
          email: normalizedEmail,
          password,
          redirect: "false",
          json: "true",
        }),
        cache: "no-store",
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || result?.url?.includes("error=")) {
        setError(getLoginFailureMessage(result, response.status));
        return;
      }

      const session = await fetchCurrentSession();
      if (!session?.user?.id) {
        setError("Your details were accepted, but the secure session could not be loaded. Please try again.");
        return;
      }

      // Whoever used this device before, their pages aren't for this person.
      await forget();
      // Long enough to see the dots turn into a tick.
      setInside(true);
      await new Promise((done) => setTimeout(done, 550));
      window.location.assign("/dashboard");
    } catch (err) {
      console.error("Login error:", err);
      setError(err instanceof TypeError ? "We can't reach 4DX. Check your internet and try again." : err instanceof Error ? err.message : "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleMicrosoftSignIn = async () => {
    setError("");
    await signIn("azure-ad", { callbackUrl: "/dashboard" });
  };

  return (
    <AuthFrame mood={inside ? "in" : loading ? "busy" : error ? "wrong" : "ready"} title="Sign in" subtitle="Pick up where your team left off" foot={<>No account yet? Ask your Admin to add you. <Link href="/privacy">Privacy</Link></>}>
      {why && !error && <AuthNote>{why}</AuthNote>}
      {error && <AuthNote tone="bad">{error}</AuthNote>}

      <form onSubmit={handleSignIn} noValidate>
        <div className="auth-fields">
          <AuthField
            label="Email"
            name="email"
            type="email"
            placeholder="you@company.com"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value.toLowerCase());
              if (error) setError("");
            }}
            onBlur={() => {
              if (email && !emailPattern.test(email.trim().toLowerCase())) {
                setError("Enter a valid email address.");
              }
            }}
            aria-invalid={Boolean(email && !emailPattern.test(email.trim().toLowerCase()))}
          />
          <AuthField
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            aside={<Link href="/forgot-password">Forgot password?</Link>}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError("");
            }}
          />
        </div>

        <PlainButton className="auth-button" type="submit" loading={loading}>
          Sign in
        </PlainButton>
      </form>

      {outlookEnabled && (
        <PlainButton className="auth-button is-second" type="button" onClick={handleMicrosoftSignIn}>
          Sign in with Outlook
        </PlainButton>
      )}
    </AuthFrame>
  );
}
