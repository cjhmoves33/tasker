#!/bin/bash
# 화면이 바뀐 PR의 스크린샷을 pr-shots 브랜치에 올리고, PR 본문에 넣을 고정 주소를 한 줄에 하나씩 찍는다(#16).
# 사용: scripts/pr-shots.sh <PR 번호> <png> [png ...]
#   파일은 pr-shots 브랜치의 pr-<번호>/<파일 이름>이 된다. 같은 이름을 다시 올리면 덮어쓰지만, 주소는 커밋 SHA로
#   고정되어 있어 앞서 PR 본문에 넣은 그림은 그대로 보인다.
#   pr-shots는 코드와 이어지지 않는 브랜치라 PR의 바뀐 파일과 main 기록에 이미지가 섞이지 않는다.
#   checkout 없이 git 기본 명령(hash-object, update-index, write-tree, commit-tree)으로 커밋해 작업 트리와 색인을 건드리지 않는다.
# 저장소가 공개라서 확인 여정의 표본 데이터로 찍은 화면만 올린다. 실제 데이터 폴더의 화면은 올리지 않는다.
set -euo pipefail
[ $# -ge 2 ] || { echo "사용: $0 <PR 번호> <png> [png ...]" >&2; exit 2; }
pr=$1
shift
[[ $pr =~ ^[0-9]+$ ]] || { echo "PR 번호가 아닙니다: $pr" >&2; exit 2; }
for f in "$@"; do
  [[ $f == *.png && -f $f ]] || { echo "PNG 파일이 아닙니다: $f" >&2; exit 2; }
done

BRANCH=pr-shots
repo=$(git remote get-url origin | sed -E 's#^(https://github\.com/|git@github\.com:)##; s#\.git$##')

# 원격의 pr-shots 끝을 부모로 잇는다. 브랜치가 아직 없으면 첫 커밋이 된다.
# 다른 이유로 못 가져왔으면 부모 없는 커밋을 만들게 되지만, 그때는 push가 앞서지 않는다며 거부한다
parent=
if git fetch -q origin "refs/heads/$BRANCH" 2>/dev/null; then parent=$(git rev-parse FETCH_HEAD); fi

work=$(mktemp -d "${TMPDIR:-/tmp}/pr-shots.XXXXXX")
trap 'rm -rf "$work"' EXIT
export GIT_INDEX_FILE=$work/index
if [ -n "$parent" ]; then git read-tree "$parent"; else git read-tree --empty; fi
for f in "$@"; do
  git update-index --add --cacheinfo "100644,$(git hash-object -w "$f"),pr-$pr/$(basename "$f")"
done
tree=$(git write-tree)
message="PR #$pr 화면 $#장"
if [ -n "$parent" ]; then
  commit=$(git commit-tree "$tree" -p "$parent" -m "$message")
else
  commit=$(git commit-tree "$tree" -m "$message")
fi
git push -q origin "$commit:refs/heads/$BRANCH"

for f in "$@"; do
  name=$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$(basename "$f")")
  echo "https://raw.githubusercontent.com/$repo/$commit/pr-$pr/$name"
done
