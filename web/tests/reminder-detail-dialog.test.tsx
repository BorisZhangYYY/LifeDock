import { create } from "@bufbuild/protobuf";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ReminderDetailDialog from "@/components/Reminder/ReminderDetailDialog";
import { MemoSchema, Visibility } from "@/types/proto/api/v1/memo_service_pb";
import { ReminderListSchema, ReminderSchema } from "@/types/proto/api/v1/reminder_service_pb";

const state = vi.hoisted(() => ({ create: vi.fn(), createMemo: vi.fn(), update: vi.fn(), list: vi.fn(), toastError: vi.fn() }));
vi.mock("@/hooks/useReminderQueries", () => ({
  useCreateReminder: () => ({ mutateAsync: state.create, isPending: false }),
  useUpdateReminder: () => ({ mutateAsync: state.update, isPending: false }),
  useDeleteReminder: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/useMemoQueries", () => ({
  useInfiniteMemos: state.list,
  useCreateMemo: () => ({ mutateAsync: state.createMemo, isPending: false }),
}));
vi.mock("@/utils/i18n", () => ({ useTranslate: () => (key: string) => key }));
vi.mock("react-hot-toast", () => ({ default: { success: vi.fn(), error: state.toastError } }));

const parent = "users/test";
const lists = [create(ReminderListSchema, { name: `${parent}/reminderLists/default` })];

function mount(title: string, edit = false) {
  const onOpenChange = vi.fn();
  render(
    <MemoryRouter>
      <ReminderDetailDialog
        open
        draft={edit ? undefined : { title }}
        reminder={edit ? create(ReminderSchema, { name: `${parent}/reminders/test`, title, reminderList: lists[0].name }) : undefined}
        parent={parent}
        lists={lists}
        onOpenChange={onOpenChange}
      />
    </MemoryRouter>,
  );
  return onOpenChange;
}

const save = () => fireEvent.click(screen.getByRole("button", { name: "common.save" }));
const linkedMemo = create(MemoSchema, { name: "memos/release", creator: parent, snippet: "Release checklist" });

async function selectMemo() {
  fireEvent.click(screen.getByRole("button", { name: "reminder.link-memo" }));
  fireEvent.change(screen.getByRole("textbox", { name: "reference.search-placeholder" }), { target: { value: 'release "Q4"' } });
  await waitFor(() =>
    expect(state.list).toHaveBeenCalledWith(
      expect.objectContaining({ filter: String.raw`creator == "users/test" && content.contains("release \"Q4\"")` }),
      { enabled: true },
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: /Release checklist/ }));
}

describe("reminder details", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    state.list.mockReturnValue({ data: { pages: [{ memos: [linkedMemo] }] } });
  });

  it("displays and saves a title with explicit line breaks", async () => {
    mount("第一行提醒\nhttps://example.com/very-long-unbroken-path", true);
    const title = screen.getByRole("textbox");
    expect(title).toHaveValue("第一行提醒\nhttps://example.com/very-long-unbroken-path");
    expect(title).toHaveAccessibleName("common.title");
    fireEvent.change(title, { target: { value: "第一行提醒\n第二行提醒" } });
    save();
    await waitFor(() =>
      expect(state.update).toHaveBeenCalledWith(
        expect.objectContaining({ reminder: expect.objectContaining({ title: "第一行提醒\n第二行提醒" }) }),
      ),
    );
  });

  it("sends the selected Memo in the same create request as the reminder", async () => {
    const onOpenChange = mount("Write release notes");
    await selectMemo();
    expect(state.create).not.toHaveBeenCalled();
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.create).toHaveBeenCalledExactlyOnceWith({
      parent,
      reminder: expect.objectContaining({ title: "Write release notes", memo: linkedMemo.name }),
    });
    expect(state.update).not.toHaveBeenCalled();
  });

  it("keeps the draft if creation fails and allows saving without the selected Memo", async () => {
    const onOpenChange = mount("Write release notes");
    state.create.mockRejectedValueOnce(new Error("a memo can link at most 3 reminders"));
    await selectMemo();
    save();
    await waitFor(() => expect(state.toastError).toHaveBeenCalledWith("a memo can link at most 3 reminders"));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "common.title" })).toHaveValue("Write release notes");
    expect(screen.getByRole("button", { name: "reminder.link-memo: Release checklist" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "common.unlink" }));
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.create).toHaveBeenLastCalledWith({ parent, reminder: expect.objectContaining({ memo: undefined }) });
  });

  it("creates a new private Memo from the reminder draft and links it on Save", async () => {
    const onOpenChange = mount("Write release notes");
    state.createMemo.mockResolvedValue(linkedMemo);
    fireEvent.click(screen.getByRole("button", { name: "reminder.new-linked-memo" }));
    fireEvent.change(screen.getByRole("textbox", { name: "reminder.new-memo-content" }), {
      target: { value: "Release checklist\n- Verify backup" },
    });
    expect(state.createMemo).not.toHaveBeenCalled();
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.createMemo).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ content: "Release checklist\n- Verify backup", visibility: Visibility.PRIVATE }),
    );
    expect(state.create).toHaveBeenCalledExactlyOnceWith({ parent, reminder: expect.objectContaining({ memo: linkedMemo.name }) });
  });

  it("uses equal Memo action columns and scrolls outside the reminder popup", () => {
    mount("Write release notes");
    const popup = screen.getByRole("dialog");
    const create = screen.getByRole("button", { name: "reminder.new-linked-memo" });
    const link = screen.getByRole("button", { name: "reminder.link-memo" });
    expect(create.parentElement).toHaveClass("grid-cols-2");
    expect(create.parentElement).toContainElement(link);
    expect(popup.parentElement).toHaveAttribute("data-slot", "dialog-viewport");
    expect(popup.parentElement).toHaveClass("overflow-y-auto");
    expect(popup.firstElementChild).not.toHaveClass("overflow-y-auto");
  });

  it("reuses the saved Memo when retrying a failed reminder save", async () => {
    const onOpenChange = mount("Write release notes");
    state.createMemo.mockResolvedValue(linkedMemo);
    state.create.mockRejectedValueOnce(new Error("Reminder temporarily unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "reminder.new-linked-memo" }));
    fireEvent.change(screen.getByRole("textbox", { name: "reminder.new-memo-content" }), { target: { value: "Release checklist" } });
    save();
    expect(await screen.findByText("reminder.memo-already-saved")).toBeVisible();
    expect(onOpenChange).not.toHaveBeenCalled();
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.createMemo).toHaveBeenCalledTimes(1);
    expect(state.create).toHaveBeenCalledTimes(2);
    expect(state.create).toHaveBeenLastCalledWith({ parent, reminder: expect.objectContaining({ memo: linkedMemo.name }) });
  });

  it("keeps the text and does not save the reminder if creating the Memo fails", async () => {
    mount("Write release notes");
    state.createMemo.mockRejectedValueOnce(new Error("Memo temporarily unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "reminder.new-linked-memo" }));
    const content = screen.getByRole("textbox", { name: "reminder.new-memo-content" });
    fireEvent.change(content, { target: { value: "Release checklist" } });
    save();
    await waitFor(() => expect(state.toastError).toHaveBeenCalledWith("Memo temporarily unavailable"));
    expect(state.create).not.toHaveBeenCalled();
    expect(content).toHaveValue("Release checklist");
  });
});
