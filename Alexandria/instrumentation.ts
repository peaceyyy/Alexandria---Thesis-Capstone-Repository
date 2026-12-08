import { formatStartupBackendLog } from "@/lib/services/school-postgres-config";

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  console.info(formatStartupBackendLog());
}
