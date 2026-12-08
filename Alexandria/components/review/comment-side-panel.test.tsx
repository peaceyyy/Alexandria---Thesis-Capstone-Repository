// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentSidePanel } from "./comment-side-panel";
import type { ReviewComment } from "./types";

function makeComment(overrides: Partial<ReviewComment> = {}): ReviewComment {
  return {
    id: 42,
    thesisId: 7,
    fieldKey: "study_type",
    comment: "Confirm whether this is a capstone.",
    createdByUserId: "mod-1",
    createdByName: "Mod Reviewer",
    createdAt: "2026-12-08T10:00:00.000Z",
    addressedAt: null,
    addressedByUserId: null,
    memberRevisedAt: null,
    ...overrides,
  };
}

describe("CommentSidePanel", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders a remove button for eligible comments and calls onDeleteComment with the comment id", async () => {
    const onDeleteComment = vi.fn();
    const user = userEvent.setup();

    render(
      <CommentSidePanel
        fieldKey="study_type"
        anchorY={100}
        comments={[makeComment({ id: 42, createdByName: "Mod Reviewer" })]}
        canComment
        onAddComment={vi.fn()}
        onDeleteComment={onDeleteComment}
        canDeleteComment={() => true}
        onClose={vi.fn()}
      />,
    );

    const removeButton = screen.getByRole("button", {
      name: /remove comment by mod reviewer/i,
    });
    await user.click(removeButton);

    expect(onDeleteComment).toHaveBeenCalledTimes(1);
    expect(onDeleteComment).toHaveBeenCalledWith(42);
  });

  it("hides the remove button when onDeleteComment is omitted or canDeleteComment returns false", () => {
    const { rerender } = render(
      <CommentSidePanel
        fieldKey="study_type"
        anchorY={100}
        comments={[makeComment({ id: 42, createdByName: "Mod Reviewer" })]}
        canComment={false}
        onAddComment={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /remove comment/i }),
    ).not.toBeInTheDocument();

    rerender(
      <CommentSidePanel
        fieldKey="study_type"
        anchorY={100}
        comments={[
          makeComment({ id: 42, createdByUserId: "mod-1", createdByName: "Mod Reviewer" }),
          makeComment({ id: 43, createdByUserId: "mod-2", createdByName: "Other Reviewer" }),
        ]}
        canComment
        onAddComment={vi.fn()}
        onDeleteComment={vi.fn()}
        canDeleteComment={(comment) => comment.createdByUserId === "mod-1"}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: /remove comment by mod reviewer/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /remove comment by other reviewer/i }),
    ).not.toBeInTheDocument();
  });
});
