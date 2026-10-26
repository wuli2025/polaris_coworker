// 共享轮询:替代各工坊手写的 setInterval —— 统一带上
//   ① 页面不可见自动停、可见恢复并立即拉一次(后台不再白烧 invoke)
//   ② 组件卸载自动清理
//   ③ start/stop 幂等
import { onUnmounted } from "vue";

export interface PollingHandle {
  start: () => void;
  stop: () => void;
  /** 当前是否在跑(含「页面隐藏暂停但逻辑上开启」) */
  readonly active: boolean;
}

export function usePolling(
  fn: () => void | Promise<void>,
  intervalMs: number
): PollingHandle {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let wanted = false; // 逻辑开关(页面隐藏时 timer 停但 wanted 仍真)
  let running = false;

  function halt() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }
  function spin() {
    if (!wanted || running || timer || document.hidden) return;
    // 上一轮结束后再计时，慢请求不会被 setInterval 叠成并发风暴，也不会发生旧响应
    // 晚到后覆盖新状态。同步 fn 同样沿用这个节拍。
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, intervalMs);
  }
  async function run() {
    if (!wanted || running || document.hidden) return;
    running = true;
    try {
      await fn();
    } catch (error) {
      // 轮询属于后台刷新；单次失败不应产生 unhandled rejection 或永久停表。
      console.error("[usePolling] poll failed", error);
    } finally {
      running = false;
      spin();
    }
  }
  function onVisibility() {
    if (!wanted) return;
    if (document.hidden) {
      halt();
    } else {
      void run(); // 回前台立刻补一次,别等下个周期
    }
  }

  document.addEventListener("visibilitychange", onVisibility);

  const handle: PollingHandle = {
    start() {
      if (wanted) return;
      wanted = true;
      void run();
    },
    stop() {
      wanted = false;
      halt();
    },
    get active() {
      return wanted;
    },
  };

  onUnmounted(() => {
    handle.stop();
    document.removeEventListener("visibilitychange", onVisibility);
  });

  return handle;
}
