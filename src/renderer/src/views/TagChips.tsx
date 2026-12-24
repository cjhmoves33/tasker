import { OverflowList } from "@astryxdesign/core/OverflowList";
import { Token } from "@astryxdesign/core/Token";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import type { Tag } from "../../../shared/domain";

export function TagChips({ tags }: { tags: Tag[] }) {
  return (
    <OverflowList
      gap={1}
      overflowRenderer={(hidden) => {
        const names = hidden.map(({ index }) => tags[index].name).join(", ");
        return (
          <>
            <Tooltip content={names}>
              <Token size="sm" label={`+${hidden.length}`} />
            </Tooltip>
            <VisuallyHidden>{names}</VisuallyHidden>
          </>
        );
      }}
    >
      {tags.map((tag) => (
        <Token key={tag.id} size="sm" label={tag.name} />
      ))}
    </OverflowList>
  );
}
