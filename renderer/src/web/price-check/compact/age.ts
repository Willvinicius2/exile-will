const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "agora", "há 5 min", "há 3 h", "há 2 dias" */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = (now - Date.parse(iso)) / 1000;
  if (Number.isNaN(seconds)) return "";
  if (seconds < MINUTE) return "agora";
  if (seconds < HOUR) return `há ${Math.floor(seconds / MINUTE)} min`;
  if (seconds < DAY) return `há ${Math.floor(seconds / HOUR)} h`;
  const days = Math.floor(seconds / DAY);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}
