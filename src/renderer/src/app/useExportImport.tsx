import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { useToast } from "@astryxdesign/core/Toast";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { type Data, type DataCounts, dataCounts } from "../../../shared/domain";
import type { FileMenuAction } from "../../../shared/ipc";

type Options = {
  /** 지금 데이터(useTasker().current). 불러오기 전(불러오는 중·실패)이면 null이고, 그동안 파일 메뉴는 아무것도 하지 않는다 */
  current: () => Data | null;
  /** useTasker().importData: 사본을 남기고 통째로 바꾼다. 실패하면 이유 */
  importData: (incoming: Data) => Promise<string | null>;
  /** 가져온 뒤 화면을 옮긴다(오늘 범위, 상세 패널 닫힘) */
  onImported: () => void;
};

const confirmText = ({ areas, projects, tasks }: DataCounts) =>
  `지금 데이터가 이 파일의 데이터로 통째로 바뀝니다. 파일에는 리스트 ${areas}개, 업무 ${projects}개, 할 일 ${tasks}개가 있습니다. ` +
  "가져오기는 ⌘Z로 실행 취소할 수 없습니다. 지금 데이터는 데이터 폴더에 사본으로 남으니, 가져오기 전으로 돌아가려면 그 사본을 다시 가져오세요.";

const failedText = (reason: string) => `가져오지 못했습니다. ${reason}. 지금 데이터는 그대로입니다.`;

export function useExportImport({ current, importData, onImported }: Options): ReactNode {
  const showToast = useToast();
  const [offer, setOffer] = useState<Data | null>(null);
  const [isImporting, setImporting] = useState(false);
  const isFileDialogOpen = useRef(false);

  async function exportNow(data: Data): Promise<void> {
    const result = await window.tasker.exportData(data);
    if (!result.ok)
      showToast({ body: `내보내지 못했습니다. ${result.reason}.`, type: "error", uniqueID: "backup-file" });
    else if (result.value === "saved") showToast({ body: "백업 파일을 저장했습니다.", uniqueID: "backup-file" });
  }

  async function openImport(): Promise<void> {
    const result = await window.tasker.openImportFile();
    if (!result.ok) showToast({ body: failedText(result.reason), type: "error", uniqueID: "backup-file" });
    else if (result.value) setOffer(result.value);
  }

  const onFileMenu = useEffectEvent((action: FileMenuAction) => {
    const data = current();
    if (isFileDialogOpen.current || offer || !data) return;
    isFileDialogOpen.current = true;
    void (action === "export" ? exportNow(data) : openImport()).finally(() => {
      isFileDialogOpen.current = false;
    });
  });
  useEffect(() => window.tasker.onFileMenu((action) => onFileMenu(action)), []);

  async function confirmImport(): Promise<void> {
    if (!offer || isImporting) return;
    setImporting(true);
    let reason: string | null;
    try {
      reason = await importData(offer);
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    } finally {
      setImporting(false);
      setOffer(null);
    }
    if (reason) {
      showToast({ body: failedText(reason), type: "error", uniqueID: "backup-file" });
      return;
    }
    onImported();
    showToast({
      body: "가져왔습니다. 가져오기 전 데이터는 데이터 폴더에 사본으로 남겼습니다.",
      uniqueID: "backup-file",
    });
  }

  return (
    <AlertDialog
      isOpen={offer !== null}
      onOpenChange={(open) => !open && !isImporting && setOffer(null)}
      title="백업 파일의 데이터로 바꿀까요?"
      description={offer ? confirmText(dataCounts(offer)) : ""}
      actionLabel="가져오기"
      cancelLabel="취소"
      isActionLoading={isImporting}
      onAction={() => void confirmImport()}
    />
  );
}
