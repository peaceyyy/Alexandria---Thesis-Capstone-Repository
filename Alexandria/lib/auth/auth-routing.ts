import type { UserRole } from "./auth-contract";

/**
 * Determines where to send a user after successful login based on their role.
 * All roles land on `/home` first and reach staff tools via the shared sidebar.
 */
export function getPostAuthDestination(_role?: UserRole): string {
  return "/home";
}
