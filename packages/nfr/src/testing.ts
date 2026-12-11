import { setTimeout as delay } from "node:timers/promises";

type WaitForInput = { check: () => void | Promise<void>; timeout?: number };

export const waitFor = async ({ check, timeout = 1000 }: WaitForInput) => {
  const deadline = performance.now() + timeout;

  while (true) {
    try {
      await check();
      return;
    } catch (error) {
      if (performance.now() >= deadline) throw error;

      await delay(20);
    }
  }
};
