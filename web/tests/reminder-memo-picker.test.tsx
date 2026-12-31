import { create } from "@bufbuild/protobuf";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ReminderMemoPicker from "@/components/Reminder/ReminderMemoPicker";
import { MemoFilterProvider } from "@/contexts/MemoFilterContext";
import { PrivacySessionProvider } from "@/contexts/PrivacySessionContext";
import { SpaceProvider } from "@/contexts/SpaceContext";
import { ViewProvider } from "@/contexts/ViewContext";
import { MemoSchema } from "@/types/proto/api/v1/memo_service_pb";

const state = vi.hoisted(() => ({ verifyPassword: vi.fn(), password: false }));
vi.mock("@/connect", () => ({ authServiceClient: state }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ userTagsSetting: { tags: { hidden: { blurContent: true } } } }) }));
vi.mock("@/hooks/usePersonalFeatures", () => ({ default: () => ({ requirePasswordForPrivateContent: state.password }) }));
vi.mock("@/hooks/useMemoQueries", () => ({
  useUpdateMemo: () => ({ mutate: vi.fn() }),
  useInfiniteMemos: () => ({ data: { pages: [{ memos: [plain, secret, file, article] }] } }),
}));
vi.mock("@/utils/i18n", async (original) => ({
  ...(await original<typeof import("@/utils/i18n")>()),
  useTranslate: () => (key: string) => key,
}));
vi.mock("react-hot-toast", () => ({ default: { error: vi.fn() } }));

const plain = create(MemoSchema, {
  name: "memos/plain",
  snippet: "Summary",
  content: "**Full text**\n\n- [ ] Review draft\n- [x] Save draft",
});
const article = create(MemoSchema, {
  name: "memos/article",
  snippet: "Field notes",
  content: [
    "# Trail report",
    ...Array.from({ length: 80 }, (_, i) => "## Section " + (i + 1) + "\n\n" + "Field notes. ".repeat(12)),
    "End of report",
  ].join("\n\n"),
});
const secret = create(MemoSchema, {
  name: "memos/private",
  tags: ["hidden"],
  snippet: "Secret summary",
  content: "Secret text\n\n#hidden",
});
const file = create(MemoSchema, { name: "memos/file", tags: ["hidden"], attachments: [{ name: "attachments/1", filename: "Secret.pdf" }] });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const selectSecret = () => fireEvent.click(screen.getAllByRole("button", { name: "reminder.protected-memo" })[0]);
const reveal = () => click("memo.click-to-show-sensitive-content");
function mount() {
  const change = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ViewProvider>
          <SpaceProvider>
            <MemoFilterProvider>
              <PrivacySessionProvider>
                <ReminderMemoPicker linked={false} parent="users/test" onChange={change} />
              </PrivacySessionProvider>
            </MemoFilterProvider>
          </SpaceProvider>
        </ViewProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  click("reminder.link-memo");
  return change;
}

describe("reminder Memo picker", () => {
  beforeEach(() => {
    state.password = false;
    state.verifyPassword.mockReset();
  });
  it("previews the body and only selects on confirmation", () => {
    const change = mount();
    click("Summary");
    expect(screen.getByText("Full text").tagName).toBe("STRONG");
    click("common.cancel");
    click("Summary");
    expect(change).not.toHaveBeenCalled();
    click("reminder.confirm-link");
    expect(change).toHaveBeenCalledExactlyOnceWith(plain);
  });
  it("renders a long Memo through its final paragraph and waits for confirmation", () => {
    const change = mount();
    click("Field notes");
    expect(screen.getByRole("heading", { name: "Trail report" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Section 80" })).toBeInTheDocument();
    expect(screen.getByText("End of report")).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    click("reminder.confirm-link");
    expect(change).toHaveBeenCalledExactlyOnceWith(article);
  });
  it("renders task lists without allowing edits in the preview", () => {
    mount();
    click("Summary");
    const tasks = screen.getAllByRole("checkbox");
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).not.toBeChecked();
    expect(tasks[1]).toBeChecked();
    for (const task of tasks) expect(task).toHaveAttribute("aria-disabled", "true");
  });
  it("hides snippets and filenames and allows linking while locked", () => {
    state.password = true;
    const change = mount();
    expect(document.body.innerHTML).not.toContain("Secret");
    selectSecret();
    expect(document.body.innerHTML).not.toContain("Secret");
    click("reminder.confirm-link");
    expect(state.verifyPassword).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledExactlyOnceWith(secret);
  });
  it("keeps reveal local when no password is required", () => {
    mount();
    selectSecret();
    reveal();
    expect(screen.getByText("Secret text")).toBeVisible();
    click("common.cancel");
    selectSecret();
    expect(screen.queryByText("Secret text")).toBeNull();
  });
  it("verifies the password and keeps the list masked after unlocking", async () => {
    state.password = true;
    state.verifyPassword.mockRejectedValueOnce(new Error("invalid")).mockResolvedValueOnce({});
    const change = mount();
    selectSecret();
    reveal();
    const submit = (password: string) => {
      fireEvent.change(screen.getByLabelText("common.password"), { target: { value: password } });
      click("setting.personal-features.unlock");
    };
    submit("wrong");
    await waitFor(() => expect(screen.getByLabelText("common.password")).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("Secret text")).toBeNull();
    submit("correct");
    expect(await screen.findByText("Secret text")).toBeVisible();
    expect(document.querySelector('[data-tag="hidden"]')).toBeVisible();
    click("common.cancel");
    expect(document.body.innerHTML).not.toContain("Secret");
    selectSecret();
    click("memo.click-to-hide-sensitive-content");
    expect(screen.queryByText("Secret text")).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });
});
