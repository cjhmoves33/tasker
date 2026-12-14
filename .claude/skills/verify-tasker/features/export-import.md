# 내보내기와 가져오기

파일 > 내보내기…는 데이터 전부를 백업 파일 하나로 저장한다. 파일 > 가져오기…는 백업 파일을 골라 확인 창을 띄우고, 가져오면 지금 데이터를 통째로 바꾼다. 바꾸기 전 데이터는 데이터 폴더에 `data.before-import-<날짜-시각>.json`으로 남고, ⌘Z로 실행 취소할 수 없다.

- 명세: `docs/spec-v3.md` "내보내기", 티켓 `.scratch/v3/issues/09-export-import.md`
- 코드: `src/renderer/src/app/useExportImport.tsx`, `src/main/index.ts`(`chooseBackupFile`, 앱 메뉴), `src/main/persistence`(`exportTo`·`readImport`·`importData`)
- 앱 메뉴는 화면 밖이라 `menu:` 단계가 메인 프로세스에서 누른다. 맥 저장·열기 창 대신 `--file-dialog`의 경로를 고른 것으로 본다. 상대 경로는 저장소 루트에서 센다

## 시나리오 1: 내보내고, 지우고, 가져와서 되돌리기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/export-import/roundtrip \
  --file-dialog=out/verify/export-import/roundtrip/backup.json \
  'menu:내보내기…' 'see:백업 파일을 저장했습니다' \
  'main:JSON.parse(require("node:fs").readFileSync(process.env.TASKER_FILE_DIALOG, "utf8")).tasks.length === 17' \
  'click-text:스탠드업' 'click-label:삭제' 'data:d.tasks.find((t) => t.title === "스탠드업").deletedAt !== null' \
  'menu:가져오기…' 'see:백업 파일의 데이터로 바꿀까요?' \
  'check:getComputedStyle(document.querySelector(".astryx-alert-dialog-title")).fontSize === "17px"' \
  'shot:확인창' 'click-label:가져오기' 'see:가져왔습니다' \
  'data:d.tasks.find((t) => t.title === "스탠드업").deletedAt === null' \
  'main:require("node:fs").readdirSync(process.env.TASKER_DATA_DIR).some((f) => f.startsWith("data.before-import-"))' \
  'key:Meta+KeyZ' 'wait:300' 'data:d.tasks.find((t) => t.title === "스탠드업").deletedAt === null' 'shot:가져온뒤'
```

보여야 할 것: `확인창.png`에 "백업 파일의 데이터로 바꿀까요?"와 파일에 든 리스트·업무·할 일 수가 보인다. 제목은 페이지 제목과 같은 17px다(#2 4번). 가져오면 지운 "스탠드업"이 돌아오고, 데이터 폴더에 가져오기 전 사본이 생기며, ⌘Z를 눌러도 가져오기 전으로 돌아가지 않는다.

## 시나리오 2: 깨진 파일은 가져오지 않는다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/export-import/broken-file \
  --file-dialog=out/verify/export-import/broken-file/broken.json \
  'main:(require("node:fs").writeFileSync(process.env.TASKER_FILE_DIALOG, "{ 깨진 파일"), true)' \
  'menu:가져오기…' 'see:가져오지 못했습니다. 파일이 깨졌거나 JSON 파일이 아닙니다' \
  'not-see:백업 파일의 데이터로 바꿀까요?' 'data:d.tasks.length === 17' 'shot:깨진파일'
```

보여야 할 것: 확인 창 없이 오류 알림만 뜨고 데이터는 그대로다.

## 시나리오 3: 쓸 수 없는 폴더로 내보내면 고치는 법을 알린다

흔한 파일 오류(권한, 디스크 공간)는 코드만 보이지 않고 고치는 법을 쓴다(#2 11번). 고른 폴더를 읽기 전용으로 만들어 권한 오류를 낸다. 문구는 저장 모듈 테스트(`persistence.test.ts`)가 지키고, 여기서는 그 문구가 알림까지 가는지 본다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/export-import/denied-folder \
  --file-dialog=out/verify/export-import/denied-folder/locked/backup.json \
  'main:((fs, dir) => (fs.mkdirSync(dir), fs.chmodSync(dir, 0o555), true))(require("node:fs"), require("node:path").dirname(process.env.TASKER_FILE_DIALOG))' \
  'menu:내보내기…' 'see:내보내지 못했습니다. 이 폴더에 쓸 수 없습니다. 폴더 권한을 확인하거나 다른 폴더를 고르세요(EACCES).' 'shot:권한없음' \
  'main:(require("node:fs").chmodSync(require("node:path").dirname(process.env.TASKER_FILE_DIALOG), 0o755), true)'
```

보여야 할 것: `권한없음.png`의 오류 알림에 고치는 법과 괄호 안의 코드가 보인다.

## 시나리오 4: 가져오기 전 사본을 다시 가져와 되돌아가기

가져오면 데이터 폴더에 가져오기 전 사본(`data.before-import-<시각>.json`)이 생긴다. 그 사본을 다시 가져오면 가져오기 전으로 돌아간다(#10, #28). 맥 열기 창 대신, 메인 프로세스에서 사본을 찾아 `TASKER_FILE_DIALOG`를 그 파일로 바꾼다(부를 때마다 읽는다).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/export-import/reimport-copy \
  --file-dialog=out/verify/export-import/reimport-copy/backup.json \
  'menu:내보내기…' 'see:백업 파일을 저장했습니다' \
  'click-text:스탠드업' 'click-label:삭제' 'data:d.tasks.find((t) => t.title === "스탠드업").deletedAt !== null' \
  'menu:가져오기…' 'see:백업 파일의 데이터로 바꿀까요?' 'click-label:가져오기' \
  'data:d.tasks.find((t) => t.title === "스탠드업").deletedAt === null' \
  'main:(() => { const fs = require("node:fs"), path = require("node:path"); const dir = process.env.TASKER_DATA_DIR; const copy = fs.readdirSync(dir).find((f) => f.startsWith("data.before-import-")); process.env.TASKER_FILE_DIALOG = path.join(dir, copy); return copy })()' \
  'menu:가져오기…' 'wait-for:!!document.querySelector("dialog[open]")' 'wait:800' 'shot:사본확인창' 'click-label:가져오기' \
  'data:d.tasks.find((t) => t.title === "스탠드업").deletedAt !== null' 'shot:되돌아간뒤'
```

보여야 할 것: `사본확인창.png`에 같은 확인 창이 뜨고, `되돌아간뒤.png`에서 "스탠드업"이 다시 목록에 없다(첫 가져오기 전처럼 휴지통에 있다).

## 시나리오 5: 가져오는 동안 들어온 명령은 거부한다

가져오기를 확인한 뒤 메인 프로세스가 답할 때까지 화면은 명령을 적용하지 않고 "가져오는 중입니다. 끝난 뒤 다시 해 주세요."를 보인다. 메뉴 막대 아이콘의 메뉴에서 한 체크는 오류 알림으로 뜬다. 답이 오면 다시 명령을 받는다. 실제 가져오기는 금방 끝나서, 메인 프로세스의 가져오기 처리기를 3초 뒤에 실패하는 것으로 바꾸고 그사이에 체크한다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/export-import/while-importing \
  --file-dialog=out/verify/export-import/while-importing/backup.json \
  'menu:내보내기…' 'see:백업 파일을 저장했습니다' \
  'main:(() => { const { ipcMain } = require("electron"); ipcMain.removeHandler("tasker:import-data"); ipcMain.handle("tasker:import-data", () => new Promise((resolve) => setTimeout(() => resolve({ ok: false, reason: "확인용으로 늦춘 가져오기" }), 3000))); return true })()' \
  'menu:가져오기…' 'see:백업 파일의 데이터로 바꿀까요?' 'click-label:가져오기' \
  'menu-bar:스탠드업' 'see:가져오는 중입니다. 끝난 뒤 다시 해 주세요.' 'shot:가져오는중' \
  'see:가져오지 못했습니다. 확인용으로 늦춘 가져오기. 지금 데이터는 그대로입니다.' \
  'data:d.tasks.find((t) => t.title === "스탠드업").completedAt === null' \
  'menu-bar:스탠드업' 'data:d.tasks.find((t) => t.title === "스탠드업").completedAt !== null'
```

보여야 할 것: `가져오는중.png`에서 확인 창의 [가져오기]가 도는 표시이고, 오른쪽 아래 오류 알림에 "가져오는 중입니다. 끝난 뒤 다시 해 주세요."가 있다.

## 함정

- `main:`의 식은 메인 프로세스(Node)에서 돈다. `require`를 쓸 수 있고 `process.env.TASKER_DATA_DIR`이 이 시나리오의 데이터 폴더다. 배열처럼 늘 참인 값을 돌려주지 않게 `.some()`처럼 참·거짓으로 끝낸다.
- 가져오기 전 사본의 이름에 든 시각은 메인 프로세스의 실제 시계다(`--today`와 다르다).
