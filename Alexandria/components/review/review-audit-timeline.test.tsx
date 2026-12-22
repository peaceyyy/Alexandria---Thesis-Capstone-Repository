// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReviewAuditTimeline } from "./review-audit-timeline";
import type { ReviewAuditEvent } from "./types";

describe("ReviewAuditTimeline", () => {
  it("renders distinct icon dots for public_released and public_withdrawn events", () => {
    const events: ReviewAuditEvent[] = [
      {
        id: 1,
        thesisId: 7,
        event: "public_released",
        description: "Released publicly",
        createdByName: "Staff Reviewer",
        createdAt: "2026-12-01T10:00:00Z",
      },
      {
        id: 2,
        thesisId: 7,
        event: "public_withdrawn",
        description: "Withdrew public access",
        createdByName: "Staff Reviewer",
        createdAt: "2026-12-02T10:00:00Z",
      },
    ];

    render(<ReviewAuditTimeline events={events} />);

    const releasedDot = screen.getByText("Released publicly").closest("li")?.querySelector("span");
    const withdrawnDot = screen.getByText("Withdrew public access").closest("li")?.querySelector("span");

    expect(releasedDot).not.toBeNull();
    expect(withdrawnDot).not.toBeNull();
    expect(releasedDot!.className).not.toBe(withdrawnDot!.className);
    expect(releasedDot!.innerHTML).not.toBe(withdrawnDot!.innerHTML);
  });
});
