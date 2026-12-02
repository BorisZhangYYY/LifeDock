import type { RefObject } from "react";
import type { Memo } from "@/types/proto/api/v1/memo_service_pb";
import type { MemoOriginScope } from "../MemoView/navigation";

export interface MemoActionMenuProps {
  cardRef?: RefObject<HTMLElement | null>;
  memo: Memo;
  parentScope: MemoOriginScope;
  readonly?: boolean;
  className?: string;
  onEdit?: () => void;
}
