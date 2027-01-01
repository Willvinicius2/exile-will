/** Exile Play Moedas, a separate program on the same computer that watches the currency exchange. */
export const MONITOR_URL = "http://127.0.0.1:4187";

export interface CoinItem {
  id: string;
  nome: string;
  img: string;
}

interface Trade {
  x: CoinItem;
  a: CoinItem;
  b: CoinItem;
  n: number;
  paga: number;
  recebe: number;
  lucro_div: number;
}

interface Position {
  id: number;
  item: CoinItem;
  moeda_a: CoinItem;
  moeda_b: CoinItem;
  onde: CoinItem | null;
  n: number;
  paga: number;
  recebe: number;
  pedir?: number;
  acao: "vender" | "baixar" | "esperar";
  resultado_div?: number;
}

interface WatchedPrice {
  preco: number;
  moeda: CoinItem;
}

interface Watched extends CoinItem {
  compra: WatchedPrice | null;
  venda: WatchedPrice | null;
  ganho: number | null;
}

export interface Hud {
  /** unix time when the hour of the prices began */
  hora: number | null;
  agora: number;
  exemplo: boolean;
  /** a window opens over the game when there is something to buy or sell */
  avisar?: boolean;
  /** unix time of the next hour of prices */
  proxima: number;
  erro: string | null;
  posicoes: Position[];
  olho: Watched[];
  sugestoes: Trade[];
}

export interface HudRow {
  key: string;
  kind: "sell" | "watch" | "buy";
  item: CoinItem;
  /** null when the prices are for one unit */
  amount: number | null;
  buy: { value: number; coin: CoinItem } | null;
  sell: { value: number; coin: CoinItem } | null;
  /** in divines, or a fraction of the price when `amount` is null */
  profit: number | null;
}

/** What was bought always shows; what is being watched comes next; ideas fill what is left. */
export function hudRows(hud: Hud, limit: number): HudRow[] {
  const sell = hud.posicoes.map((p): HudRow => ({
    key: `p${p.id}`,
    kind: "sell",
    item: p.item,
    amount: p.n,
    buy: { value: p.paga, coin: p.moeda_a },
    sell: { value: p.pedir ?? p.recebe, coin: p.onde ?? p.moeda_b },
    profit: p.resultado_div ?? null,
  }));
  const watch = hud.olho.map((w): HudRow => ({
    key: `w${w.id}`,
    kind: "watch",
    item: w,
    amount: null,
    buy: w.compra && { value: w.compra.preco, coin: w.compra.moeda },
    sell: w.venda && { value: w.venda.preco, coin: w.venda.moeda },
    profit: w.ganho,
  }));
  const buy = hud.sugestoes
    .slice(0, Math.max(0, limit - sell.length - watch.length))
    .map((s): HudRow => ({
      key: `s${s.x.id}`,
      kind: "buy",
      item: s.x,
      amount: s.n,
      buy: { value: s.paga, coin: s.a },
      sell: { value: s.recebe, coin: s.b },
      profit: s.lucro_div,
    }));
  return [...sell, ...watch, ...buy];
}

/** The exchange publishes one closed hour at a time, so up to about 2 hours is normal. */
export function isStale(hud: Hud, now = hud.agora): boolean {
  return hud.hora != null && now - hud.hora > 3 * 3600;
}

const hourText = (time: number) => `${new Date(time * 1000).getHours()}h`;
/** The prices are the average of this hour. */
export function hoursText(hud: Hud): string {
  if (hud.hora == null) return "Sem preços ainda";
  return `Preços das ${hourText(hud.hora)} às ${hourText(hud.hora + 3600)}`;
}

/** What to tell after the player asked for the newest prices. */
export function refreshText(before: number | null, hud: Hud): string {
  if (hud.hora !== before && hud.hora != null) return "Preços atualizados";
  if (hud.erro) return hud.erro;
  const next = new Date(hud.proxima * 1000).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `Já é o mais novo, o próximo sai às ${next}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString("pt-BR", {
    maximumFractionDigits: Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2,
  });
}

export function formatProfit(row: HudRow): string {
  if (row.profit == null) return "";
  const n = row.amount == null ? row.profit * 100 : row.profit;
  const text =
    row.amount == null
      ? `${Math.round(Math.abs(n))}%`
      : formatNumber(Math.abs(n));
  return (n >= 0 ? "+" : "−") + text;
}

export async function fetchHud(): Promise<Hud> {
  const res = await fetch(`${MONITOR_URL}/api/hud`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`monitor answered ${res.status}`);
  return await res.json();
}

export async function fetchItems(): Promise<CoinItem[]> {
  const res = await fetch(`${MONITOR_URL}/api/itens`);
  if (!res.ok) throw new Error(`monitor answered ${res.status}`);
  return await res.json();
}

async function post(route: string, body: object): Promise<Response> {
  const res = await fetch(`${MONITOR_URL}/api/${route}`, {
    method: "POST",
    headers: { "X-Moedas": "1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`monitor answered ${res.status}`);
  return res;
}

/** Makes the monitor look for a newer hour now. */
export async function fetchNewest(): Promise<Hud> {
  return await (await post("atualizar", {})).json();
}

export async function setWatched(id: string, on: boolean): Promise<void> {
  await post("olho", { x: id, ligar: on });
}

export async function setAlerts(on: boolean): Promise<void> {
  await post("config", { popup: on });
}
