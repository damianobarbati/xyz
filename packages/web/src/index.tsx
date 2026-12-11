import * as React from "react";
import { PageLoading } from "#web/components/PageLoading.tsx";

type LayoutProps = {
  children: React.ReactNode;
};

export const Layout = ({ children }: LayoutProps) => {
  const content = <React.Suspense fallback={<PageLoading />}>{children}</React.Suspense>;
  return content;
};
