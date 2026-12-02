import { create } from "@bufbuild/protobuf";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import MemoActionMenu from "@/components/MemoActionMenu";
import { MemoSchema } from "@/types/proto/api/v1/memo_service_pb";

vi.mock("@/components/MemoActionMenu/hooks", () => ({ useMemoActionHandlers: () => ({}) }));
vi.mock("@/components/MemoActionMenu/MemoMoveDialog", () => ({ default: () => null }));
vi.mock("@/hooks/useCurrentUser", () => ({ default: () => undefined }));
vi.mock("@/utils/i18n", () => ({ useTranslate: () => (key: string) => key }));

const memo = create(MemoSchema, { name: "memos/test", creator: "users/owner" });

function Card() {
  const cardRef = useRef<HTMLElement>(null);
  return (
    <article ref={cardRef} tabIndex={-1}>
      <MemoActionMenu memo={memo} parentScope="all" readonly cardRef={cardRef} />
      <p>Memo text</p>
      <a href="/memos/another">A link</a>
    </article>
  );
}

function openContext(target: HTMLElement) {
  fireEvent.pointerDown(target, { button: 2, pointerType: "mouse", clientX: 20, clientY: 30 });
  const event = createEvent.contextMenu(target, { button: 2, clientX: 20, clientY: 30 });
  fireEvent(target, event);
  return event;
}

describe("Memo context actions", () => {
  it("opens the existing menu from plain text without offering readonly write actions", async () => {
    render(<Card />);
    expect(openContext(screen.getByText("Memo text")).defaultPrevented).toBe(true);
    const menu = await screen.findByRole("menu", { name: "common.more" });
    expect(screen.getByRole("menuitem", { name: "common.copy" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "common.delete" })).not.toBeInTheDocument();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.getByRole("article")).toHaveFocus();
  });

  it("leaves links to the native browser context menu", () => {
    render(<Card />);
    expect(openContext(screen.getByRole("link")).defaultPrevented).toBe(false);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
