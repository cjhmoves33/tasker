#!/bin/zsh
# 앱을 표본 데이터로 띄워 화면을 한 장 찍는다(개발 빌드 전용, docs/design/modules.md 5장).
# 먼저: npx electron-vite build
# 사용: scripts/capture/shot.sh <이름> '<첫 화면 상태 JSON>' ['<화면에서 실행할 스크립트>']
#   결과: out/capture/<이름>.png, 로그: out/capture/<이름>.log ([script-result], [blocked-*] 줄 확인)
# 환경 변수: SEED=<표본 json>(기본 seed.json), CHMOD_RO=1(데이터 폴더 읽기 전용 → 저장 실패 테스트),
#            TASKER_THEME=dark|light, KEEP_DATA=1(앞 실행의 데이터 폴더를 그대로 씀 → 다시 켠 앱 테스트)
#   데이터 폴더 안 chromium/ 에 localStorage(화면 설정)가 남는다.
set -u
ROOT=${0:A:h:h:h}
OUT=$ROOT/out/capture
DATA=$OUT/data
mkdir -p $OUT
chmod -R u+w $DATA 2>/dev/null
if [ -z "${KEEP_DATA:-}" ]; then
  rm -rf $DATA && mkdir -p $DATA
  cp ${SEED:-$ROOT/scripts/capture/seed.json} $DATA/data.json
fi
mkdir -p $DATA/chromium # 읽기 전용 테스트(CHMOD_RO)에서도 Chromium 저장소는 쓸 수 있게 미리 만든다
[ -n "${CHMOD_RO:-}" ] && chmod 555 $DATA
rm -f $OUT/$1.png
cd $ROOT
(TASKER_THEME="${TASKER_THEME:-}" TASKER_DATA_DIR=$DATA TASKER_SHOT=$OUT/$1.png TASKER_STATE="$2" TASKER_SCRIPT="${3:-}" \
  npx --no-install electron . > $OUT/$1.log 2>&1 &)
for i in $(seq 1 40); do [ -f $OUT/$1.png ] && break; sleep 0.5; done
sleep 0.5; pkill -f "$ROOT/node_modules/electron/dist" 2>/dev/null
[ -n "${CHMOD_RO:-}" ] && chmod 755 $DATA
if [ -f $OUT/$1.png ]; then echo $OUT/$1.png; grep -hE '\[script-result\]|\[blocked-' $OUT/$1.log; else echo "NO SHOT"; tail -20 $OUT/$1.log; fi
