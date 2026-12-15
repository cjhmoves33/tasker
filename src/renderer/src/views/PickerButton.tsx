import { Popover } from "@astryxdesign/core/Popover";
import { Fragment, type ReactElement, type ReactNode, useState } from "react";

export function PickerButton({
  windowLabel,
  button,
  children,
}: {
  windowLabel: string;
  button: ReactElement;
  children: (close: () => void) => ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [timesOpened, setTimesOpened] = useState(0);
  return (
    <Popover
      label={windowLabel}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (open) setTimesOpened((n) => n + 1);
        setIsOpen(open);
      }}
      padding={4}
      content={<Fragment key={timesOpened}>{children(() => setIsOpen(false))}</Fragment>}
    >
      {button}
    </Popover>
  );
}
