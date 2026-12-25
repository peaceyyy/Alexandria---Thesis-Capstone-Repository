import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DatePicker } from "@/app/upload/_components/date-picker";

describe("DatePicker", () => {
  it("uses one date control and emits the selected calendar date", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();

    render(
      <DatePicker
        label="publication date"
        value="2026-05-07"
        max="2026-07-15"
        onChange={onChange}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /select publication date/i }),
    );

    expect(screen.getByRole("dialog", { name: "Publication date" })).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /friday, may 8th, 2026/i }),
    );

    expect(onChange).toHaveBeenCalledWith("2026-05-08");
  });

  it("uses the provided field label and clears an optional date when clearable", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();

    render(
      <DatePicker
        label="conference presentation date"
        clearable
        value="2026-05-07"
        max="2026-07-15"
        onChange={onChange}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /select conference presentation date/i }),
    );
    expect(screen.getByRole("dialog", { name: "Conference presentation date" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /clear date/i }));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("merges calendar layout classes with theme color overrides", async () => {
    const user = userEvent.setup();

    render(
      <DatePicker
        label="publication date"
        value="2026-05-07"
        max="2026-07-15"
        onChange={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /select publication date/i }),
    );

    const dialog = screen.getByRole("dialog", { name: "Publication date" });

    const weekdayHeaders = within(dialog).getAllByRole("columnheader", { hidden: true });
    expect(weekdayHeaders).toHaveLength(7);
    for (const header of weekdayHeaders) {
      expect(header).toHaveClass("flex-1", "text-center", "text-[var(--color-text-muted)]");
    }

    const nav = dialog.querySelector(".rdp-nav");
    expect(nav).toHaveClass("pointer-events-none");

    const prevButton = within(dialog).getByRole("button", { name: /go to the previous month/i });
    const nextButton = within(dialog).getByRole("button", { name: /go to the next month/i });
    expect(prevButton).toHaveClass("pointer-events-auto", "size-(--cell-size)", "text-[var(--color-text-muted)]");
    expect(nextButton).toHaveClass("pointer-events-auto", "size-(--cell-size)", "text-[var(--color-text-muted)]");

    const dayButton = within(dialog).getByRole("button", { name: /may 7th, 2026/i });
    expect(dayButton).toHaveClass("rdp-day_button", "text-[var(--color-text)]");

    const captionLabels = dialog.querySelectorAll(".rdp-caption_label");
    expect(captionLabels).toHaveLength(2);
    for (const label of captionLabels) {
      expect(label).toHaveClass("flex", "items-center", "text-[var(--color-text)]");
    }
  });

  it("keeps a fixed 6-week grid height across 4-, 5-, and 6-week months so the popover does not flip sides", async () => {
    const user = userEvent.setup();

    render(
      <DatePicker
        label="proposal approval date"
        value=""
        max="2026-10-31"
        onChange={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /select proposal approval date/i }),
    );

    const dialog = screen.getByRole("dialog", { name: "Proposal approval date" });
    const prevButton = within(dialog).getByRole("button", {
      name: /go to the previous month/i,
    });

    const expectSixFixedWeeks = () => {
      const weeks = dialog.querySelectorAll(".rdp-week");
      expect(weeks).toHaveLength(6);
      for (const week of weeks) {
        expect(week).toHaveClass("min-h-(--cell-size)");
      }
    };

    // October 2026 (5-week month)
    expectSixFixedWeeks();

    // September 2026 (5-week month)
    await user.click(prevButton);
    expectSixFixedWeeks();

    // August 2026 (6-week month)
    await user.click(prevButton);
    expectSixFixedWeeks();

    // July 2026 (5-week month)
    await user.click(prevButton);
    expectSixFixedWeeks();

    // February 2026 (4-week month)
    const monthSelect = within(dialog).getByRole("combobox", {
      name: /choose the month/i,
    });
    await user.selectOptions(monthSelect, "1");
    expectSixFixedWeeks();
  });
});
