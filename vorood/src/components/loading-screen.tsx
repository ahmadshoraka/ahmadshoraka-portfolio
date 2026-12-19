import { Spinner } from "@/components/spinner";

export function LoadingScreen({ message }: { message: string }) {
  return (
    <div className="loading-screen" role="status" aria-live="polite" aria-busy="true">
      <Spinner size="md" />
      <p>{message}</p>
    </div>
  );
}
