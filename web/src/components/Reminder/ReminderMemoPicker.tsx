import { timestampDate } from "@bufbuild/protobuf/wkt";
import { FileTextIcon, LoaderCircleIcon, LockIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useDebouncedEffect } from "@/hooks/useDebouncedEffect";
import { useInfiniteMemos } from "@/hooks/useMemoQueries";
import { DEFAULT_LIST_MEMOS_PAGE_SIZE } from "@/lib/constants";
import { buildMemoCreatorFilter } from "@/lib/resource-names";
import { isMemoBlurred } from "@/lib/tag";
import { cn } from "@/lib/utils";
import { State } from "@/types/proto/api/v1/common_pb";
import type { Memo } from "@/types/proto/api/v1/memo_service_pb";
import { useTranslate } from "@/utils/i18n";
import ReminderMemoPreview from "./ReminderMemoPreview";

interface Props {
  parent: string;
  linked: boolean;
  disabled?: boolean;
  onChange: (memo: Memo | undefined) => void;
}

const memoLabel = (memo: Memo) => memo.snippet || memo.attachments[0]?.filename || memo.name;

export default function ReminderMemoPicker({ parent, linked, disabled, onChange }: Props) {
  const t = useTranslate();
  const { userTagsSetting } = useAuth();
  const [preview, setPreview] = useState<Memo>();
  const triggerLabel = linked ? t("reminder.replace-memo") : t("reminder.link-memo");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  useDebouncedEffect(() => setQuery(search.trim()), 250, [search]);
  const creator = buildMemoCreatorFilter(parent);
  const filter = creator && query ? `${creator} && content.contains(${JSON.stringify(query)})` : creator;
  const memos = useInfiniteMemos({ filter, state: State.NORMAL, pageSize: DEFAULT_LIST_MEMOS_PAGE_SIZE }, { enabled: open && !!creator });
  const waitingForSearch = search.trim() !== query || memos.isPending;
  const options = memos.data?.pages.flatMap((page) => page.memos) ?? [];

  const onOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setSearch("");
      setQuery("");
    }
    setPreview(undefined);
    setOpen(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Unlink overlays the trigger so linking a Memo never narrows the action column. */}
      <div className="relative min-w-0">
        <DialogTrigger
          disabled={disabled}
          render={
            <Button
              variant="outline"
              className={cn("w-full min-w-0 gap-1.5 px-2 transition-colors", linked && "pe-9")}
              aria-label={triggerLabel}
            />
          }
        >
          <FileTextIcon className="size-4 text-primary" />
          <span className="truncate">{triggerLabel}</span>
        </DialogTrigger>
        {linked && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute end-0 top-0"
            aria-label={t("common.unlink")}
            disabled={disabled}
            onClick={() => onChange(undefined)}
          >
            <XIcon className="size-4" />
          </Button>
        )}
      </div>
      <DialogContent initialFocus={searchRef}>
        {preview ? (
          <ReminderMemoPreview
            memo={preview}
            blurred={isMemoBlurred(preview, userTagsSetting)}
            onCancel={() => setPreview(undefined)}
            onConfirm={() => {
              onChange(preview);
              onOpenChange(false);
            }}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t("reminder.link-memo")}</DialogTitle>
            </DialogHeader>
            <Input
              ref={searchRef}
              aria-label={t("reference.search-placeholder")}
              placeholder={t("reference.search-placeholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="max-h-[min(45dvh,22rem)] overflow-y-auto" aria-busy={waitingForSearch || memos.isFetchingNextPage}>
              {waitingForSearch ? (
                <LoaderCircleIcon aria-hidden className="mx-auto my-4 size-5 animate-spin text-muted-foreground" />
              ) : (
                <>
                  {options.map((memo) => (
                    <button
                      key={memo.name}
                      type="button"
                      className="block w-full min-w-0 rounded-md px-2 py-2 text-start hover:bg-accent focus-visible:bg-accent"
                      onClick={() => setPreview(memo)}
                    >
                      {memo.createTime && (
                        <span className="block text-xs text-muted-foreground">{timestampDate(memo.createTime).toLocaleString()}</span>
                      )}
                      {isMemoBlurred(memo, userTagsSetting) ? (
                        <span className="flex items-center gap-1 text-sm text-muted-foreground">
                          <LockIcon className="size-4" />
                          {t("reminder.protected-memo")}
                        </span>
                      ) : (
                        <span className="line-clamp-2 wrap-anywhere text-sm">{memoLabel(memo)}</span>
                      )}
                    </button>
                  ))}
                  {memos.isError ? (
                    <div className="flex items-center justify-between gap-2 p-2 text-sm text-muted-foreground">
                      <span>{t("search.load-error")}</span>
                      <Button size="sm" variant="outline" onClick={() => void memos.refetch()}>
                        {t("search.retry")}
                      </Button>
                    </div>
                  ) : options.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">{t("reference.no-memos-found")}</p>
                  ) : memos.hasNextPage ? (
                    <Button
                      variant="ghost"
                      className="w-full"
                      disabled={memos.isFetchingNextPage}
                      onClick={() => void memos.fetchNextPage()}
                    >
                      {t("memo.load-more")}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
