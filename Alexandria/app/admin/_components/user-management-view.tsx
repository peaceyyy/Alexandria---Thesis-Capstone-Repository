"use client";

import {
  MailWarning,
  Shield,
  ShieldCheck,
  ShieldMinus,
  UserCheck,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState, useTransition } from "react";
import {
  changeUserRoleAction,
  deactivateUserAction,
  reactivateUserAction,
} from "@/app/admin/actions";
import {
  DEACTIVATION_NOTICE_CATEGORIES,
  type DeactivationNoticeCategory,
} from "@/lib/auth/deactivation-reasons";
import type {
  PaginationMeta,
  UserAdminRow,
  UserRole,
  UserRoleCounts,
} from "@/lib/services/types";
import { DataTable, type Column } from "./data-table";
import actionStyles from "./row-actions.module.css";
import { StatCard } from "./stat-card";
import { StatusBadge } from "./status-badge";

type ManagedRole = Extract<UserRole, "member" | "moderator">;

type UserManagementViewProps = {
  rows: UserAdminRow[];
  pagination: PaginationMeta;
  role: UserRole;
  roleCounts: UserRoleCounts;
  viewerName: string;
  emailDeliveryEnabled?: boolean;
};

const ROLE_TABS: Array<{ role: UserRole; label: string }> = [
  { role: "member", label: "Members" },
  { role: "moderator", label: "Moderators" },
  { role: "admin", label: "Administrators" },
];

function displayAffiliation(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function UserManagementView({
  rows,
  pagination,
  role,
  roleCounts,
  viewerName,
  emailDeliveryEnabled = false,
}: UserManagementViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [deactivationTarget, setDeactivationTarget] =
    useState<UserAdminRow | null>(null);
  const [roleChangeTarget, setRoleChangeTarget] =
    useState<UserAdminRow | null>(null);
  const [userCategory, setUserCategory] = useState<
    DeactivationNoticeCategory | ""
  >("");
  const [userNotice, setUserNotice] = useState("");
  const [reason, setReason] = useState("");

  const isMemberList = role === "member";
  const isModeratorList = role === "moderator";
  const isAdministratorList = role === "admin";
  const targetRole: ManagedRole | null = isMemberList
    ? "moderator"
    : isModeratorList
      ? "member"
      : null;
  const title = ROLE_TABS.find((tab) => tab.role === role)?.label
    ?? "Accounts";
  const statIcon = isMemberList
    ? UserCheck
    : isModeratorList
      ? ShieldCheck
      : Shield;
  const totalPages = Math.max(
    1,
    Math.ceil(pagination.total_count / pagination.limit),
  );

  function refreshAfterMutation(message: string) {
    setFeedback({ tone: "success", message });
    router.refresh();
  }

  function changePage(page: number) {
    const params = new URLSearchParams(window.location.search);
    params.set("page", String(page));
    router.push(`?${params.toString()}`);
  }

  function handleRoleChange(row: UserAdminRow) {
    if (!targetRole) {
      return;
    }

    setFeedback(null);
    setRoleChangeTarget(row);
  }

  function handleRoleChangeConfirm() {
    if (!targetRole || !roleChangeTarget) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const result = await changeUserRoleAction(roleChangeTarget.id, targetRole);
      if (result.error) {
        setFeedback({ tone: "error", message: result.error.message });
        return;
      }

      const profileName = roleChangeTarget.profile_name;
      setRoleChangeTarget(null);
      refreshAfterMutation(
        `${profileName} is now a ${targetRole}.`,
      );
    });
  }

  function handleReactivate(row: UserAdminRow) {
    setFeedback(null);
    startTransition(async () => {
      const result = await reactivateUserAction(row.id);
      if (result.error) {
        setFeedback({ tone: "error", message: result.error.message });
        return;
      }

      refreshAfterMutation(`${row.profile_name} was reactivated.`);
    });
  }

  function handleDeactivateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deactivationTarget || !userCategory) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const result = await deactivateUserAction(deactivationTarget.id, reason, {
        userCategory,
        userNotice: userNotice.trim() || undefined,
      });
      if (result.error) {
        setFeedback({ tone: "error", message: result.error.message });
        return;
      }

      const profileName = deactivationTarget.profile_name;
      const deliveryStatus = result.data.noticeDeliveryStatus;
      setDeactivationTarget(null);
      setUserCategory("");
      setUserNotice("");
      setReason("");

      const deliverySuffix =
        deliveryStatus === "sent"
          ? " Email notice sent."
          : deliveryStatus === "not_configured"
            ? " Email notice was not sent (SMTP/domain delivery is not configured yet)."
            : deliveryStatus === "failed"
              ? " Email notice failed to send."
              : "";

      refreshAfterMutation(`${profileName} was deactivated.${deliverySuffix}`);
    });
  }

  const accountColumns: Column<UserAdminRow>[] = [
    { key: "profile_name", header: "Name" },
    { key: "email", header: "Email" },
    {
      key: "affiliation",
      header: "Affiliation",
      render: (row) => displayAffiliation(row.affiliation),
    },
    {
      key: "account_status",
      header: "Status",
      render: (row) => (
        <StatusBadge
          status={
            isAdministratorList
              ? "protected"
              : row.deactivated_at
                ? "deactivated"
                : "active"
          }
        />
      ),
    },
  ];

  const actionColumn: Column<UserAdminRow> = {
    key: "actions",
    header: "Actions",
    render: (row) => (
      <div className={actionStyles.actions}>
        <button
          type="button"
          className={`${actionStyles.btn} ${actionStyles.edit}`}
          disabled={isPending || Boolean(row.deactivated_at)}
          onClick={() => handleRoleChange(row)}
          aria-label={`${isMemberList ? "Promote" : "Demote"} ${row.profile_name}`}
          title={
            row.deactivated_at
              ? "Reactivate this account before changing its role."
              : undefined
          }
        >
          {isMemberList ? (
            <ShieldCheck size={14} aria-hidden />
          ) : (
            <ShieldMinus size={14} aria-hidden />
          )}
          <span className={actionStyles.btnLabel}>
            {isMemberList ? "Promote" : "Demote"}
          </span>
        </button>
        {row.deactivated_at ? (
          <button
            type="button"
            className={`${actionStyles.btn} ${actionStyles.restore}`}
            disabled={isPending}
            onClick={() => handleReactivate(row)}
            aria-label={`Reactivate ${row.profile_name}`}
          >
            <UserCheck size={14} aria-hidden />
            <span className={actionStyles.btnLabel}>Reactivate</span>
          </button>
        ) : (
          <button
            type="button"
            className={`${actionStyles.btn} ${actionStyles.delete}`}
            disabled={isPending}
            onClick={() => {
              setFeedback(null);
              setUserCategory("");
              setUserNotice("");
              setReason("");
              setDeactivationTarget(row);
            }}
            aria-label={`Deactivate ${row.profile_name}`}
          >
            <UserX size={14} aria-hidden />
            <span className={actionStyles.btnLabel}>Deactivate</span>
          </button>
        )}
      </div>
    ),
  };

  const columns = isAdministratorList
    ? accountColumns
    : [...accountColumns, actionColumn];

  return (
    <div className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">
        Good day, <span className="text-[var(--color-brand-bright)]">{viewerName}</span>!
      </h1>

      <div>
        <h2 className="text-lg font-bold text-[var(--color-text)]">User Management</h2>
        <p className="mt-1 text-sm text-[var(--color-text-muted)] opacity-70">
          View accounts by role and manage member or moderator access.
        </p>
      </div>

      <nav
        aria-label="User account roles"
        className="flex w-fit flex-wrap gap-1 rounded-[9px] border border-[var(--color-separator)] bg-[var(--color-surface-alt)] p-1"
      >
        {ROLE_TABS.map((tab) => {
          const isActive = role === tab.role;
          return (
            <Link
              key={tab.role}
              href={`/admin/users?role=${tab.role}`}
              aria-current={isActive ? "page" : undefined}
              className={
                isActive
                  ? "rounded-[7px] bg-[var(--color-brand)]/20 px-4 py-2 text-sm font-semibold text-[var(--color-text)]"
                  : "rounded-[7px] px-4 py-2 text-sm font-semibold text-[var(--color-text-muted)] opacity-70 transition-colors hover:bg-[var(--color-text)]/5 hover:text-[var(--color-text)]"
              }
            >
              {tab.label}
              <span
                className={
                  isActive
                    ? "ml-2 rounded-full bg-[var(--color-brand-bright)]/25 px-2 py-0.5 text-xs text-[var(--color-brand-bright)]"
                    : "ml-2 rounded-full bg-[var(--color-text)]/10 px-2 py-0.5 text-xs"
                }
              >
                {roleCounts[tab.role]}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="max-w-xs">
        <StatCard
          icon={statIcon}
          value={pagination.total_count}
          label={
            isAdministratorList
              ? "Protected Administrators"
              : `Registered ${title}`
          }
        />
      </div>

      {isAdministratorList ? (
        <p className="rounded-[8px] border border-[var(--color-brand-bright)]/20 bg-[var(--color-brand-bright)]/[0.07] px-4 py-3 text-sm text-[var(--color-brand-bright)]">
          Administrator accounts are visible here for transparency but cannot
          be modified from the dashboard.
        </p>
      ) : null}

      {feedback ? (
        <p
          role={feedback.tone === "error" ? "alert" : "status"}
          className={
            feedback.tone === "error"
              ? "text-sm text-[var(--color-danger)]"
              : "text-sm text-[var(--color-success)]"
          }
        >
          {feedback.message}
        </p>
      ) : null}

      <DataTable
        title={title}
        columns={columns}
        data={rows}
        pageSize={pagination.limit}
        rowKey="id"
        page={pagination.page}
        totalPages={totalPages}
        onPageChange={changePage}
      />

      {deactivationTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/10 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-title"
        >
          <form
            onSubmit={handleDeactivateSubmit}
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)] p-6 shadow-2xl"
          >
            <h2
              id="deactivate-title"
              className="text-lg font-bold text-[var(--color-text)]"
            >
              Deactivate {deactivationTarget.profile_name}
            </h2>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">
              Their profile and thesis credits will remain. They will be
              denied authenticated access until an administrator reactivates
              the account.
            </p>
            {!emailDeliveryEnabled ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-[7px] border border-[var(--color-chip-yellow-bd)] bg-[var(--color-chip-yellow-bg)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--color-chip-yellow-text)]">
                <MailWarning size={16} aria-hidden className="mt-0.5 shrink-0" />
                <p>
                  Email notifications are not configured yet (DCISM domain /
                  SMTP pending). The user-facing fields below are wired and
                  ready, but no email will be sent automatically yet.
                </p>
              </div>
            ) : null}
            <label
              htmlFor="deactivation-category"
              className="mt-5 block text-sm font-semibold text-[var(--color-text)]"
            >
              Reason shared with user
            </label>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Used in the deactivation email notice once email delivery is
              enabled. Never shown on the public login screen.
            </p>
            <select
              id="deactivation-category"
              required
              value={userCategory}
              onChange={(event) =>
                setUserCategory(
                  event.target.value as DeactivationNoticeCategory | "",
                )
              }
              className="mt-2 h-11 w-full rounded-[7px] border border-[var(--color-border-interactive)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)] outline-none focus:border-[var(--color-brand-bright)]"
            >
              <option value="">Select a user-facing reason</option>
              {DEACTIVATION_NOTICE_CATEGORIES.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
            <label
              htmlFor="deactivation-user-notice"
              className="mt-4 block text-sm font-semibold text-[var(--color-text)]"
            >
              Note for user{" "}
              <span className="font-normal text-[var(--color-text-muted)]">
                (optional)
              </span>
            </label>
            <textarea
              id="deactivation-user-notice"
              maxLength={300}
              value={userNotice}
              onChange={(event) => setUserNotice(event.target.value)}
              placeholder="Optional guidance on next steps or how to request reactivation..."
              className="mt-1.5 min-h-20 w-full rounded-[7px] border border-[var(--color-border-interactive)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-text)] placeholder:text-[var(--color-placeholder)] outline-none focus:border-[var(--color-brand-bright)]"
            />
            <label
              htmlFor="deactivation-reason"
              className="mt-4 block text-sm font-semibold text-[var(--color-text)]"
            >
              Internal audit reason
            </label>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Saved to the internal admin audit log only. Not shared with the
              user.
            </p>
            <textarea
              id="deactivation-reason"
              required
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Internal details for administrator auditing..."
              className="mt-1.5 min-h-24 w-full rounded-[7px] border border-[var(--color-border-interactive)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-text)] placeholder:text-[var(--color-placeholder)] outline-none focus:border-[var(--color-brand-bright)]"
            />
            {feedback?.tone === "error" ? (
              <p role="alert" className="mt-3 text-sm text-[var(--color-danger-text)]">
                {feedback.message}
              </p>
            ) : null}
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setDeactivationTarget(null)}
                className="min-h-11 rounded-[7px] border border-[var(--color-border-interactive)] px-4 py-2 text-sm font-semibold text-[var(--color-text)] hover:bg-[var(--color-text)]/5 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending || !userCategory || !reason.trim()}
                className="min-h-11 rounded-[7px] bg-[var(--color-danger)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending ? "Deactivating..." : "Deactivate"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {roleChangeTarget && targetRole ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/10 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-change-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)] p-6 shadow-2xl">
            <h2
              id="role-change-title"
              className="text-lg font-bold text-[var(--color-text)]"
            >
              {isMemberList ? "Promote" : "Demote"} {roleChangeTarget.profile_name} to {targetRole}?
            </h2>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">
              This changes the account&apos;s access immediately. The user can
              continue using Alexandria with their new role.
            </p>
            {feedback?.tone === "error" ? (
              <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">
                {feedback.message}
              </p>
            ) : null}
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setRoleChangeTarget(null)}
                className="rounded-[7px] border border-[var(--color-separator)] px-4 py-2 text-sm font-semibold text-[var(--color-text)] transition hover:bg-[var(--color-text)]/5"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleRoleChangeConfirm}
                className="rounded-[7px] bg-[var(--color-brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--color-brand-bright)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending
                  ? "Updating..."
                  : isMemberList
                    ? "Promote to Moderator"
                    : "Demote to Member"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
