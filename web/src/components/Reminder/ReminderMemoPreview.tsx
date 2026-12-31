import { timestampDate } from "@bufbuild/protobuf/wkt";
import { EyeIcon, LockIcon } from "lucide-react";
import { useState } from "react";
import MemoContent from "@/components/MemoContent";
import { MemoPreviewProvider } from "@/components/MemoPreview/MemoPreview";
import PrivacyUnlockDialog from "@/components/PrivacyUnlockDialog";
import { Button } from "@/components/ui/button";
import { DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePrivacySession } from "@/contexts/PrivacySessionContext";
import usePersonalFeatures from "@/hooks/usePersonalFeatures";
import type { Memo } from "@/types/proto/api/v1/memo_service_pb";
import { useTranslate } from "@/utils/i18n";
import { filterInlineManagedAttachments } from "@/utils/managed-attachment";

interface Props {
  memo: Memo;
  blurred: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ReminderMemoPreview({ memo, blurred, onCancel, onConfirm }: Props) {
  const t = useTranslate();
  const session = usePrivacySession();
  const { requirePasswordForPrivateContent } = usePersonalFeatures();
  const [revealed, setRevealed] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const visible = !blurred || (requirePasswordForPrivateContent ? session.isMemoUnlocked(memo.name) : revealed);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("reminder.preview-memo")}</DialogTitle>
        {memo.createTime && <span className="text-xs text-muted-foreground">{timestampDate(memo.createTime).toLocaleString()}</span>}
      </DialogHeader>
      <div className="max-h-[min(45dvh,22rem)] min-w-0 overflow-auto">
        {visible ? (
          <>
            {blurred && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => (requirePasswordForPrivateContent ? session.lockMemo(memo.name) : setRevealed(false))}
              >
                <LockIcon className="size-4" />
                {t("memo.click-to-hide-sensitive-content")}
              </Button>
            )}
            <MemoPreviewProvider>
              <MemoContent className="pointer-events-none" memoName={memo.name} content={memo.content} attachments={memo.attachments} />
            </MemoPreviewProvider>
            {filterInlineManagedAttachments(memo.content, memo.attachments).map((attachment) => (
              <p key={attachment.name} className="wrap-anywhere text-sm text-muted-foreground">
                {attachment.filename}
              </p>
            ))}
          </>
        ) : (
          <div className="relative grid min-h-32 place-items-center overflow-hidden rounded-lg bg-muted/50">
            <div aria-hidden className="absolute inset-x-6 space-y-3 blur-lg">
              <div className="h-3 rounded bg-foreground/25" />
              <div className="h-3 w-2/3 rounded bg-foreground/25" />
            </div>
            <Button
              className="relative"
              variant="outline"
              size="sm"
              onClick={() => (requirePasswordForPrivateContent ? setUnlockOpen(true) : setRevealed(true))}
            >
              <EyeIcon className="size-4" />
              {t("memo.click-to-show-sensitive-content")}
            </Button>
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button onClick={onConfirm}>{t("reminder.confirm-link")}</Button>
      </DialogFooter>
      {unlockOpen && <PrivacyUnlockDialog open onOpenChange={setUnlockOpen} onUnlocked={() => session.unlockMemo(memo.name)} />}
    </>
  );
}
