"use client";

import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import * as React from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Spinner } from "@/components/dashboard/spinner";

export function LoginForm({ quotation = false }: { quotation?: boolean }) {
  const [visible, setVisible] = React.useState(false);
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);

    try {
      const { error } = await authClient.signIn.email({ email, password });
      if (error) {
        setError(error.message || "Invalid email or password.");
        setLoading(false);
        return;
      }
      if (quotation) return window.location.replace("/admin");
      // Keep the spinner running until the dashboard takes over.
      const petal = new URLSearchParams(window.location.search).get("studio") === "petalstories";
      router.push(petal ? "/dashboard?studio=petalstories" : "/dashboard");
    } catch {
      setError("Could not reach the server. Try again.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="email">Email address</label>
      <div className="login-input">
        <Mail size={18} />
        <input
          type="email"
          id="email"
          placeholder="you@studio.com"
          autoComplete="email"
          required
          disabled={loading}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <label htmlFor="password">Password</label>
      <div className="login-input">
        <LockKeyhole size={18} />
        <input
          type={visible ? "text" : "password"}
          id="password"
          placeholder="Enter your password"
          autoComplete="current-password"
          required
          disabled={loading}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="login-submit" disabled={loading}>
        {loading ? (
          <>
            <Spinner /> Signing in…
          </>
        ) : (
          <>
            Sign in <ArrowRight size={18} />
          </>
        )}
      </button>
    </form>
  );
}
