/** Password hooks used by the forgot/reset password pages. */
import { trpc } from "./trpc";

function errorOf(error: { message?: string } | null) {
  return error ? { message: error.message || "Something went wrong." } : null;
}

export function useRequestPasswordReset() {
  const m = trpc.auth.requestPasswordReset.useMutation();
  return { requestPasswordReset: m.mutateAsync, isLoading: m.isPending, error: errorOf(m.error), isSuccess: m.isSuccess, reset: m.reset };
}

export function useResetPassword() {
  const m = trpc.auth.resetPassword.useMutation();
  return { resetPassword: m.mutateAsync, isLoading: m.isPending, error: errorOf(m.error), isSuccess: m.isSuccess, reset: m.reset };
}
