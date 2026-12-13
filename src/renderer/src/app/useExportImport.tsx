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

/**
 * 확인 창 설명(spec-v3 사용자 이야기 74): 통째로 바뀜, 파일에 든 수, ⌘Z로 실행 취소할 수 없음, 지금 데이터는 사본으로 남음.
 * ⌘Z는 용어집의 "실행 취소"로 쓴다. "되돌리기"는 용어집에서 완료한 업무를 다시 진행 중으로 돌리는 말이다(2026-12-11 v3 UI 점검 B)
 */
const confirmText = ({ areas, projects, tasks }: DataCounts) =>
  `지금 데이터가 이 파일의 데이터로 통째로 바뀝니다. 파일에는 리스트 ${areas}개, 업무 ${projects}개, 할 일 ${tasks}개가 있습니다. ` +
  "가져오기는 ⌘Z로 실행 취소할 수 없습니다. 지금 데이터는 데이터 폴더에 사본으로 남으니, 가져오기 전으로 돌아가려면 그 사본을 다시 가져오세요.";

const failedText = (reason: string) => `가져오지 못했습니다. ${reason}. 지금 데이터는 그대로입니다.`;

/**
 * 파일 메뉴의 "내보내기…"·"가져오기…"(spec-v3 "내보내기와 가져오기"). 돌려준 확인 창을 화면에 둔다.
 * main은 맥 저장·열기 창과 저장 모듈만 맡고, 흐름은 데이터의 주인인 화면이 잇는다.
 * - 내보내기: 그 순간의 지금 데이터(저장을 기다리던 변경 포함)를 main에 넘긴다.
 * - 가져오기: main이 고른 파일을 읽어 준 데이터로 확인 창을 띄우고, 확인하면 importData로 바꾼다.
 *   못 읽었거나 바꾸지 못했으면 이유를 안내로 보이고 아무것도 바꾸지 않는다.
 * 하나씩만 한다: 저장·열기 창이나 확인 창이 떠 있는 동안 파일 메뉴를 다시 고르면 무시한다.
 */
export function useExportImport({ current, importData, onImported }: Options): ReactNode {
  const showToast = useToast();
  // 확인 창에 띄운 가져올 데이터. 개수는 그릴 때 센다(dataCounts)
  const [offer, setOffer] = useState<Data | null>(null);
  const [isImporting, setImporting] = useState(false);
  // main의 저장·열기 창이 떠 있는 동안
  const busy = useRef(false);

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
    if (busy.current || offer || !data) return;
    busy.current = true;
    void (action === "export" ? exportNow(data) : openImport()).finally(() => {
      busy.current = false;
    });
  });
  useEffect(() => window.tasker.onFileMenu((action) => onFileMenu(action)), []);

  // 바꾸는 동안에는 확인 창을 열어 둔 채 단추에 돌아가는 표시를 띄운다(화면을 누를 수 없다).
  // 끝나면 성공·실패·예외 어느 쪽이든 돌아가는 표시를 끄고 확인 창을 닫는다(finally). 예외도 실패 안내로 보인다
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
    // "전 데이터"는 "모든 데이터"로도 읽혀 "가져오기 전 데이터"로 쓴다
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
