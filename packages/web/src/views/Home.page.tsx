import { Redirect } from "virtual:ssg/router";
import { Button } from "nano-ux";
import * as React from "react";
import { AuthForm } from "#web/components/AuthForm.tsx";
import { PageLoading } from "#web/components/PageLoading.tsx";
import { useSession } from "#web/hooks/useSession.ts";

export const Page = () => {
  const [registering, setRegistering] = React.useState(false);
  const session = useSession();

  const handleRetry = async () => {
    await session.mutate();
  };

  const handleToggle = () => {
    setRegistering(!registering);
  };

  if (session.isLoading) {
    const loading = <PageLoading label="Signing in" />;
    return loading;
  }

  if (session.error && !session.unauthorized)
    return (
      <div role="alert">
        Unable to restore your session.{" "}
        <Button variant="ghost" onClick={handleRetry}>
          Try again
        </Button>
      </div>
    );

  if (session.data && !session.error) return <Redirect to="/dashboard" replace />;

  const content = (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg px-5 py-12">
      <img className="h-12 w-32 object-cover dark:invert" src="/logo.svg" alt="XYZ" width={128} height={128} />
      <section className="card w-full max-w-sm">
        <h1 className="mb-6">{registering ? "Create account" : "Sign in"}</h1>
        <AuthForm key={String(registering)} registering={registering} />
        <Button className="mt-6 w-full" variant="outline" type="button" onClick={handleToggle}>
          {registering ? "Already have an account? Sign in" : "Create an account"}
        </Button>
      </section>
    </main>
  );

  return content;
};
