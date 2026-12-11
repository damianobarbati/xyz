import { Spinner } from "nano-ux";

type PageLoadingProps = {
  className?: string;
  label?: string;
};

export const PageLoading = ({ className, label = "Loading" }: PageLoadingProps) => {
  const content = (
    <main className={className}>
      <div className="flex min-h-dvh items-center justify-center bg-bg" role="status" aria-label={label}>
        <Spinner centered={false} label={label} />
      </div>
    </main>
  );

  return content;
};
