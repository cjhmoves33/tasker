import { DropdownMenu, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { PRIORITIES, type Priority } from "../../../shared/domain";
import { PRIORITY_LABEL } from "../app/format";
import { PRIORITY_LOOK } from "./common";

export function PriorityButton({ priority, onChange }: { priority: Priority; onChange: (priority: Priority) => void }) {
  const name = `우선순위 ${PRIORITY_LABEL[priority]}`;
  return (
    <DropdownMenu
      alignment="end"
      renderTrigger={(trigger) => (
        <IconButton
          {...trigger}
          label={name}
          tooltip={name}
          icon={<Icon {...PRIORITY_LOOK[priority]} size="sm" />}
          size="sm"
          variant="ghost"
        />
      )}
    >
      <DropdownMenuRadioGroup
        label="우선순위"
        value={priority}
        onChange={(v) => {
          const picked = PRIORITIES.find((p) => p === v);
          if (picked) onChange(picked);
        }}
      >
        {PRIORITIES.map((p) => (
          <DropdownMenuRadioItem
            key={p}
            value={p}
            label={PRIORITY_LABEL[p]}
            icon={<Icon {...PRIORITY_LOOK[p]} size="sm" />}
          />
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenu>
  );
}
