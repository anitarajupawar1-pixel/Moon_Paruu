declare global { interface Window { MoonMemory: { readMemories: typeof readMemories; addMemory: typeof addMemory; updateMemory: typeof updateMemory; deleteMemory: typeof deleteMemory; clearMemories: typeof clearMemories; getMemoryContext: typeof getMemoryContext } } }
export type MoonMemoryItem = { id: string; text: string; createdAt: number; updatedAt: number };
const KEY = "moon.longTermMemory.v1";
const LIMIT = 100;
function read(): MoonMemoryItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter((item): item is MoonMemoryItem => !!item && typeof item.id === "string" && typeof item.text === "string" && typeof item.createdAt === "number" && typeof item.updatedAt === "number").slice(0, LIMIT);
  } catch { return []; }
}
function write(items: MoonMemoryItem[]): void {
  localStorage.setItem(KEY, JSON.stringify(items.slice(0, LIMIT)));
}
export function readMemories(): MoonMemoryItem[] { return read(); }
export function addMemory(text: string): MoonMemoryItem[] {
  const value = text.trim().slice(0, 500);
  if (!value) return read();
  const now = Date.now();
  const items = [{ id: `${now}-${Math.random().toString(36).slice(2, 8)}`, text: value, createdAt: now, updatedAt: now }, ...read()].slice(0, LIMIT);
  write(items); return items;
}
export function updateMemory(id: string, text: string): MoonMemoryItem[] {
  const value = text.trim().slice(0, 500);
  const items = read().map(item => item.id === id && value ? { ...item, text: value, updatedAt: Date.now() } : item);
  write(items); return items;
}
export function deleteMemory(id: string): MoonMemoryItem[] {
  const items = read().filter(item => item.id !== id); write(items); return items;
}
export function clearMemories(): void { write([]); }
export function getMemoryContext(): string {
  const items = read();
  if (!items.length) return "";
  return "SAVED USER MEMORIES (use only when relevant; do not invent or contradict):\n" + items.map(item => "- " + item.text).join("\n");
}
const api = { readMemories, addMemory, updateMemory, deleteMemory, clearMemories, getMemoryContext };
window.MoonMemory = api;
