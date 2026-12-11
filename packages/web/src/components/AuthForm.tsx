import { navigate } from "virtual:ssg/router";
import { Button, Form, Input } from "nano-ux";
import { FetchError } from "ofetch";
import * as React from "react";
import { useForm } from "react-hook-form";
import { useSWRConfig } from "swr";
import useSWRMutation from "swr/mutation";
import { AuthCodeSchema, AuthLoginInputSchema, AuthRegisterInputSchema } from "types/Auth.ts";
import type { User } from "types/User.ts";
import { login, registerUser, requestCode, SESSION_KEY } from "#web/api.ts";

type AuthFormProps = { className?: string; registering: boolean };
type FormValues = { name: string; email: string; password: string; code: string };
type Credentials = { email: string; password: string };

export const AuthForm = ({ className, registering }: AuthFormProps) => {
  const { mutate } = useSWRConfig();
  const [sent, setSent] = React.useState<Credentials | null>(null);
  const loginMutation = useSWRMutation("/auth/login", login);
  const registerMutation = useSWRMutation("/auth/register", registerUser);
  const codeMutation = useSWRMutation("/auth/code", requestCode);
  const schema = registering ? AuthRegisterInputSchema : AuthLoginInputSchema;

  const form = useForm<FormValues>({
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { name: "", email: "", password: "", code: "" },
  });

  const {
    setError,
    clearErrors,
    resetField,
    setFocus,
    formState: { errors, isSubmitting },
  } = form;

  React.useEffect(() => {
    if (sent) setFocus("code");
  }, [sent, setFocus]);

  const complete = async (user: User) => {
    await mutate(SESSION_KEY, user, { revalidate: false });
    navigate("/dashboard", { replace: true });
  };

  const reportError = (error: unknown) => {
    let message = "Unable to continue. Please try again.";

    if (error instanceof FetchError) {
      if (error.status === 401) message = "Invalid email or password.";

      if (error.status === 409) message = "Email already registered. Sign in instead.";

      if (error.status === 429) message = "Too many attempts. Try again later.";

      if (error.status === 502) message = "Unable to send email. Try again.";

      if (error.data && ["INVALID_CODE", "INVALID_2FA_CODE"].includes(error.data.code)) {
        setError("code", { message: "Enter a valid code or request a new one." }, { shouldFocus: true });
        return;
      }
    }

    setError("root", { message });
  };

  const send = async (params: FormValues) => {
    const parsed = schema.parse(params);
    const credentials = { email: parsed.email, password: parsed.password };

    try {
      await codeMutation.trigger({ ...credentials, scope: registering ? "register" : "login" });
      resetField("code");
      setSent(credentials);
    } catch (error) {
      if (
        !registering &&
        error instanceof FetchError &&
        error.status === 409 &&
        error.data &&
        error.data.code === "CODE_NOT_REQUIRED"
      ) {
        const user = await loginMutation.trigger({ ...credentials, code: null });

        await complete(user);
        return;
      }

      throw error;
    }
  };

  const handleSubmit = async (params: FormValues) => {
    clearErrors("root");

    try {
      if (!sent) {
        await send(params);
        return;
      }

      if (registering) {
        const user = await registerMutation.trigger({ ...params, ...sent });

        await complete(user);
        return;
      }

      const user = await loginMutation.trigger({ ...sent, code: params.code });

      await complete(user);
    } catch (error) {
      reportError(error);
    }
  };

  const handleResend = async () => {
    clearErrors();

    try {
      await send(form.getValues());
    } catch (error) {
      reportError(error);
    }
  };

  const handleInput = (event: React.FormEvent<HTMLFormElement>) => {
    const input = event.target;

    if (input instanceof HTMLInputElement && ["email", "password"].includes(input.name)) {
      setSent(null);
      resetField("code");
    }
  };

  const validate = (field: "email" | "password", value: string) => {
    const parsed = schema.shape[field].safeParse(value);
    const result = parsed.success || parsed.error.issues[0].message;
    return result;
  };

  const busy = isSubmitting || codeMutation.isMutating;

  const content = (
    <Form className={className} form={form} onSubmit={handleSubmit} onInput={handleInput}>
      <div className="space-y-5">
        {registering && (
          <div>
            <Input
              label="Name"
              name="name"
              error=""
              readOnly={busy}
              autoComplete="name"
              aria-invalid={!!errors.name}
              aria-describedby="auth-name-error"
              rules={{
                validate: (value) => {
                  const parsed = AuthRegisterInputSchema.shape.name.safeParse(value);
                  const result = parsed.success || parsed.error.issues[0].message;
                  return result;
                },
              }}
            />
            {errors.name && (
              <span id="auth-name-error" className="text-sm text-danger" role="alert">
                {errors.name.message}
              </span>
            )}
          </div>
        )}
        <div>
          <Input
            label="Email"
            name="email"
            error=""
            readOnly={busy}
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.email}
            aria-describedby="auth-email-error"
            rules={{ validate: (value) => validate("email", value) }}
          />
          {errors.email && (
            <span id="auth-email-error" className="text-sm text-danger" role="alert">
              {errors.email.message}
            </span>
          )}
        </div>
        <div>
          <Input
            label="Password"
            name="password"
            error=""
            readOnly={busy}
            type="password"
            autoComplete={registering ? "new-password" : "current-password"}
            aria-invalid={!!errors.password}
            aria-describedby="auth-password-error"
            rules={{ validate: (value) => validate("password", value) }}
          />
          {errors.password && (
            <span id="auth-password-error" className="text-sm text-danger" role="alert">
              {errors.password.message}
            </span>
          )}
        </div>
        {sent && (
          <div>
            <Input
              label="Email code"
              name="code"
              error=""
              readOnly={busy}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={5}
              aria-invalid={!!errors.code}
              aria-describedby="auth-code-error"
              rules={{
                validate: (value) => {
                  if (!sent) return true;

                  const parsed = AuthCodeSchema.safeParse(value);
                  const result = parsed.success || parsed.error.issues[0].message;
                  return result;
                },
              }}
            />
            {errors.code && (
              <span id="auth-code-error" className="text-sm text-danger" role="alert">
                {errors.code.message}
              </span>
            )}
          </div>
        )}
        {errors.root && (
          <p className="text-sm text-danger" role="alert">
            {errors.root.message}
          </p>
        )}
        <Button className="w-full" variant={registering ? "outline" : "solid"} type="submit" loading={busy}>
          {registering ? "Create account" : "Sign in"}
        </Button>
        {sent && (
          <Button className="w-full" variant="ghost" type="button" disabled={busy} onClick={handleResend}>
            Resend code
          </Button>
        )}
      </div>
    </Form>
  );

  return content;
};
