import { FetchError, ofetch } from "ofetch";

import {
  type AuthCodeRequest,
  AuthCodeRequestSchema,
  type AuthLoginRequest,
  AuthLoginRequestSchema,
  AuthLoginResponseSchema,
  type AuthRegisterRequest,
  AuthRegisterRequestSchema,
  AuthRegisterResponseSchema,
  AuthSessionResponseSchema,
} from "types/Auth.ts";

import { ENV } from "#web/env.ts";

export const SESSION_KEY = "/auth/session";

export const api = ofetch.create({
  retry: 0,
  credentials: "include",
  onRequest: ({ options }) => {
    if (!ENV) throw new Error("API requests require browser configuration");

    options.baseURL = ENV.API_URL;
  },
});

export const login = async (url: string, { arg }: { arg: AuthLoginRequest }) => {
  const body = AuthLoginRequestSchema.parse(arg);
  const response = await api<unknown>(url, { method: "POST", body });
  const result = AuthLoginResponseSchema.parse(response);
  return result;
};

export const registerUser = async (url: string, { arg }: { arg: AuthRegisterRequest }) => {
  const body = AuthRegisterRequestSchema.parse(arg);
  const response = await api<unknown>(url, { method: "POST", body });
  const result = AuthRegisterResponseSchema.parse(response);
  return result;
};

export const requestCode = async (url: string, { arg }: { arg: AuthCodeRequest }) => {
  const body = AuthCodeRequestSchema.parse(arg);

  await api(url, { method: "POST", body });
};

export const logout = async (url: string) => {
  await api(url, { method: "POST" });
};

export const getCurrentUser = async (url: string) => {
  const response = await api<unknown>(url);
  const result = AuthSessionResponseSchema.parse(response);
  return result;
};

export const isUnauthorized = (error: unknown) => {
  const result = error instanceof FetchError && error.status === 401;
  return result;
};
