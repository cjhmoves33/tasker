import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Tokenizer } from "@astryxdesign/core/Tokenizer";
import { createStaticSource } from "@astryxdesign/core/Typeahead";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import type { Tag } from "../../../shared/domain";
import type { Dispatch } from "../app/useTasker";
import { useRejectionToast } from "./common";

const toItem = (tag: Tag) => ({ id: tag.id, label: tag.name });

export function TagLine({
  taskId,
  tags,
  tagOptions,
  dispatch,
}: {
  taskId: string;
  tags: Tag[];
  tagOptions: Tag[];
  dispatch: Dispatch;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const rejectionToast = useRejectionToast();
  const tagSource = useMemo(() => createStaticSource(tagOptions.map(toItem)), [tagOptions]);
  const untag = (tagId: string) => dispatch({ type: "task.untag", id: taskId, tagId }, rejectionToast);

  if (!isAdding)
    return (
      <HStack gap={1} align="center" wrap="wrap">
        {tags.map((tag) => (
          <Token key={tag.id} size="sm" label={tag.name} onRemove={() => untag(tag.id)} />
        ))}
        <Button
          label="태그 추가"
          icon={<Icon icon={Plus} size="sm" color="secondary" />}
          variant="ghost"
          size="sm"
          onClick={() => setIsAdding(true)}
        >
          <Text color="secondary">태그</Text>
        </Button>
      </HStack>
    );
  return (
    <Tokenizer
      label="태그"
      isLabelHidden
      placeholder="태그 이름 입력 후 Enter"
      size="sm"
      width="100%"
      hasCreate
      hasAutoFocus
      hasEntriesOnFocus
      debounceMs={0}
      searchSource={tagSource}
      value={tags.map(toItem)}
      onChange={(_, change) => {
        if (change.type === "add" || change.type === "create")
          dispatch({ type: "task.tag", id: taskId, name: change.item.label }, rejectionToast);
        else if (change.type === "remove") untag(change.item.id);
      }}
      onBlur={() => setIsAdding(false)}
      emptySearchText="Enter로 새 태그를 만듭니다"
    />
  );
}
