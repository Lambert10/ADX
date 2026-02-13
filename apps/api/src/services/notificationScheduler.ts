import { dispatchDueNotifications, generateApprovalReminders } from "./notifications";

let timer: NodeJS.Timeout | null = null;

export function startNotificationScheduler(): void {
  if (timer) {
    return;
  }

  const everySeconds = Number(process.env.NOTIFICATIONS_DISPATCH_INTERVAL_SEC || 60);
  const intervalMs = Math.max(15, everySeconds) * 1000;

  timer = setInterval(() => {
    void runNotificationCycle();
  }, intervalMs);

  void runNotificationCycle();
}

async function runNotificationCycle(): Promise<void> {
  try {
    await generateApprovalReminders();
    await dispatchDueNotifications();
  } catch (error) {
    console.error("Notification scheduler error", error);
  }
}
