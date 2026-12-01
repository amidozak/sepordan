const FARM_KEY = "sepordan.farmId";

export function loadFarmId() {
  return localStorage.getItem(FARM_KEY);
}

export function saveFarmId(id: string | null) {
  if (!id) localStorage.removeItem(FARM_KEY);
  else localStorage.setItem(FARM_KEY, id);
}
