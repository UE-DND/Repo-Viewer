export const scrollToTop = ({ duration = 800 }: { duration?: number } = {}): Promise<void> =>
  new Promise((resolve) => {
    const startTop = window.scrollY;
    if (startTop === 0) {
      resolve();
      return;
    }
    const startTime = performance.now();
    const step = (now: number): void => {
      const progress = Math.min((now - startTime) / duration, 1);
      window.scrollTo(0, startTop * Math.pow(1 - progress, 4));
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
