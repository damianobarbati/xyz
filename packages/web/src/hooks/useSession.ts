import useSWR from "swr";
import { getCurrentUser, isUnauthorized, SESSION_KEY } from "#web/api.ts";

export const useSession = () => {
  const session = useSWR(SESSION_KEY, getCurrentUser, { shouldRetryOnError: false });
  const unauthorized = isUnauthorized(session.error);
  const result = { ...session, unauthorized };
  return result;
};
