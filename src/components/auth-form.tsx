"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const registering = mode === "register";
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(data: FormData) {
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    const { error } = registering
      ? await authClient.signUp.email({ name: String(data.get("name")).trim(), email, password })
      : await authClient.signIn.email({ email, password });
    if (!error) return true;
    setError(
      error.status === 429
        ? "Too many attempts. Wait a minute, then try again."
        : error.status === 401
          ? "That email and password don't match."
          : error.code?.startsWith("USER_ALREADY_EXISTS")
            ? "This email already has an account. Log in instead."
            : error.status && error.status < 500 && error.message
              ? error.message
              : "Something went wrong on our side. Try again in a moment.",
    );
    return false;
  }

  return (
    <div className="w-full max-w-sm">
      <h1 className="text-3xl font-semibold">{registering ? "Create your account" : "Welcome back"}</h1>
      <p className="mt-2 text-muted">
        {registering ? "Then add your team and write your first note." : "Log in to see your team's feedback."}
      </p>
      <form
        // Keeps credentials out of the URL if someone submits before the page is ready.
        method="post"
        className="mt-8 grid gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setError("");
          setPending(true);
          try {
            if (await submit(data)) {
              // A full load, so nothing rendered while signed out is reused.
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              return window.location.assign("/dashboard");
            }
          } catch {
            setError("Couldn't connect. Check your internet and try again.");
          }
          setPending(false);
        }}
      >
        {registering && (
          <label className="grid gap-2 text-sm font-semibold">
            Your name
            <input name="name" dir="auto" required maxLength={100} autoComplete="name" className="field min-h-12 font-normal" />
          </label>
        )}
        <label className="grid gap-2 text-sm font-semibold">
          Email
          <input name="email" type="email" required autoComplete="email" className="field min-h-12 font-normal" />
        </label>
        <div className="grid gap-2">
          <label htmlFor="password" className="text-sm font-semibold">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={registering ? 8 : undefined}
            maxLength={128}
            autoComplete={registering ? "new-password" : "current-password"}
            aria-describedby={registering ? "password-hint" : undefined}
            className="field min-h-12"
          />
          {registering && <p id="password-hint" className="text-sm text-muted">At least 8 characters.</p>}
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-negative-soft px-4 py-3 text-sm font-medium text-negative-ink">{error}</p>
        )}
        <button disabled={pending} className="btn btn-sun min-h-12 text-base">
          {pending ? "One moment…" : registering ? "Create account" : "Log in"}
        </button>
      </form>
      <p className="mt-6 text-sm text-muted">
        {registering ? "Already have an account? " : "New here? "}
        <Link href={registering ? "/login" : "/register"} className="font-semibold text-ink underline underline-offset-4">
          {registering ? "Log in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
