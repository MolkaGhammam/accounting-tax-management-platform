import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { ChatSendButton } from "../ChatSendButton";
import { SignOutButton } from "../SignOutButton";

async function accessibilityViolations(container: HTMLElement) {
  return (
    await axe.run(container, {
      rules: {
        // jsdom cannot calculate rendered color contrast; keep that check in manual UI QA.
        "color-contrast": { enabled: false },
      },
    })
  ).violations;
}

describe("Work controls", () => {
  it("disables submission for empty and whitespace-only messages", () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <ChatSendButton draft="   " loading={false} label="إرسال" locale="ar" onSubmit={onSubmit} />,
    );
    expect(screen.getByRole("button", { name: "إرسال" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "إرسال" }));
    expect(onSubmit).not.toHaveBeenCalled();
    rerender(<ChatSendButton draft="سؤال" loading={false} label="إرسال" locale="ar" onSubmit={onSubmit} />);
    expect(screen.getByRole("button", { name: "إرسال" })).toBeEnabled();
  });

  it("keeps the sign-out control named when responsive text is visually hidden", () => {
    render(<SignOutButton label="تسجيل الخروج" onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "تسجيل الخروج" })).toBeInTheDocument();
  });

  it("has no automated accessibility violations for the critical controls", async () => {
    const { container } = render(
      <div>
        <ChatSendButton draft="سؤال" loading={false} label="إرسال" locale="ar" onSubmit={() => {}} />
        <SignOutButton label="تسجيل الخروج" onClick={() => {}} />
      </div>,
    );
    expect(await accessibilityViolations(container)).toEqual([]);
  });
});
