"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { api } from "@/lib/api";
import { setToken } from "@/lib/auth";
import { extractErrorMessage } from "@/lib/errors";
import type { AuthResponse } from "@/lib/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AuthFormProps = {
  mode: "login" | "register";
};

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const isLogin = mode === "login";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!isLogin && password !== confirmPassword) {
      setError("Confirm password must match the password field.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (isLogin) {
        const response = await api.post<AuthResponse>("/auth/login", { email, password });
        setToken(response.data.token);
        router.push("/dashboard");
        router.refresh();
      } else {
        await api.post<AuthResponse>("/auth/register", { email, password });
        router.push("/login");
      }
    } catch (submitError) {
      setError(extractErrorMessage(submitError, "Unable to reach the backend."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="frame-grid flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-5xl overflow-hidden rounded-[2rem] border border-border/70 bg-card/80 shadow-[0_24px_80px_rgba(87,68,32,0.18)] lg:grid lg:grid-cols-[1.1fr_0.9fr]">
        <section className="hidden border-r border-border/70 bg-primary px-10 py-14 text-primary-foreground lg:block">
          <p className="font-display text-4xl tracking-[0.22em]">FINDAI</p>
          <div className="mt-24 max-w-md space-y-6">
            <p className="font-display text-5xl leading-tight">
              Local document reasoning with a dashboard that matches the pipeline.
            </p>
            <p className="text-sm uppercase tracking-[0.24em] text-primary-foreground/70">
              Upload. Chunk. Retrieve. Answer.
            </p>
          </div>
        </section>
        <section className="bg-card/90 p-6 md:p-10">
          <Card className="border-0 bg-transparent shadow-none">
            <CardHeader className="px-0">
              <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">
                {isLogin ? "Welcome Back" : "Create Account"}
              </p>
              <CardTitle>{isLogin ? "Login to FindAI" : "Register for FindAI"}</CardTitle>
              <CardDescription>
                {isLogin
                  ? "Use your email and password to access the dashboard."
                  : "Create a local account for document uploads and chat sessions."}
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              <form className="space-y-5" onSubmit={handleSubmit}>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={isLogin ? "current-password" : "new-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </div>
                {!isLogin ? (
                  <div className="space-y-2">
                    <Label htmlFor="confirm-password">Confirm password</Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      required
                    />
                  </div>
                ) : null}
                {error ? (
                  <Alert>
                    <AlertTitle>Request failed</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                ) : null}
                <Button className="w-full" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {isLogin ? "Login" : "Register"}
                </Button>
              </form>
              <p className="mt-6 text-sm text-muted-foreground">
                {isLogin ? "Need an account?" : "Already registered?"}{" "}
                <Link className="font-semibold text-primary underline-offset-4 hover:underline" href={isLogin ? "/register" : "/login"}>
                  {isLogin ? "Create one" : "Go to login"}
                </Link>
              </p>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );
}
