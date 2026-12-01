const PERSON_KEY = "sepordan.personId";
const FARM_KEY = "sepordan.farmId";

export function loadPersonId() {
  return localStorage.getItem(PERSON_KEY);
}

export function savePersonId(id: string) {
  localStorage.setItem(PERSON_KEY, id);
}

export function loadFarmId() {
  return localStorage.getItem(FARM_KEY);
}

export function saveFarmId(id: string | null) {
  if (!id) localStorage.removeItem(FARM_KEY);
  else localStorage.setItem(FARM_KEY, id);
}
