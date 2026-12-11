import { navigate, type PageRoute, Redirect } from "virtual:ssg/router";
import { Button } from "nano-ux";
import { useSWRConfig } from "swr";
import useSWRMutation from "swr/mutation";
import { logout, SESSION_KEY } from "#web/api.ts";
import { Assistant } from "#web/components/Assistant.tsx";
import { PageLoading } from "#web/components/PageLoading.tsx";
import { useSession } from "#web/hooks/useSession.ts";

export const route = { render: "client" } satisfies PageRoute;

export const Page = () => {
  const session = useSession();

  const { mutate } = useSWRConfig();
  const logoutMutation = useSWRMutation("/auth/logout", logout);

  const handleRetry = async () => {
    await session.mutate();
  };

  const handleLogout = async () => {
    try {
      await logoutMutation.trigger();

      await mutate(SESSION_KEY, null, { revalidate: false });
      navigate("/", { replace: true });
    } catch {
      return;
    }
  };

  if (session.isLoading) {
    const loading = <PageLoading />;
    return loading;
  }

  if (session.error && !session.unauthorized)
    return (
      <div role="alert">
        Unable to load your dashboard.{" "}
        <Button variant="ghost" onClick={handleRetry}>
          Try again
        </Button>
      </div>
    );

  if (!session.data || session.unauthorized) return <Redirect to="/" replace />;

  const { email, id: userId } = session.data;

  const content = (
    <main className="mx-auto flex h-dvh max-w-4xl flex-col gap-4 p-3 sm:p-6">
      <header className="flex min-h-11 items-center justify-between gap-3 px-1">
        <h1 className="mb-0 shrink-0 text-xl leading-tight sm:text-2xl">XYZ assistant</h1>
        <div className="flex min-w-0 items-center gap-3">
          <span className="truncate text-sm text-fg-muted" title={email}>
            {email}
          </span>
          <Button
            className="shrink-0"
            variant="outline"
            type="button"
            loading={logoutMutation.isMutating}
            onClick={handleLogout}
          >
            Logout
          </Button>
        </div>
      </header>
      {logoutMutation.error && <p role="alert">Unable to log out. Try again.</p>}
      <Assistant key={userId} className="card-shell flex min-h-0 flex-1 flex-col overflow-hidden" />
    </main>
  );

  return content;
};
