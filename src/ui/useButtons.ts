import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { attachKeyboard } from "../input/keyboard";

export function useButtons(onChange: (mask: number, previous: number) => void) {
  const [held, setHeld] = useState(0);
  const keyboard = useRef(0);
  const touch = useRef(0);
  const mask = useRef(0);
  const handler = useRef(onChange);
  useLayoutEffect(() => {
    handler.current = onChange;
  });

  const update = useCallback(() => {
    const previous = mask.current;
    mask.current = keyboard.current | touch.current;
    setHeld(mask.current);
    handler.current(mask.current, previous);
  }, []);

  useEffect(
    () =>
      attachKeyboard((next) => {
        keyboard.current = next;
        update();
      }),
    [update],
  );

  const onTouchMask = useCallback(
    (next: number) => {
      touch.current = next;
      update();
    },
    [update],
  );

  return { held, onTouchMask };
}
