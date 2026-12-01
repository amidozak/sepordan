export type FarmType =
  | "orchard"
  | "rice"
  | "vegetable"
  | "greenhouse"
  | "mixed";

export type Person = { id: string; name: string; phone?: string };

export type FarmSummary = {
  id: string;
  name: string;
  type: FarmType;
  created_at: string;
  role_key: string;
  role_name_fa: string;
  revenue_a?: number;
  revenue_b?: number;
  cost_a?: number;
  cost_b?: number;
  share_note?: string;
  party_a_name?: string;
  party_b_name?: string;
};

export type WorkCard = {
  id: string;
  title: string;
  original_instruction: string | null;
  place_text: string | null;
  due_date: string | null;
  status: string;
  created_at: string;
  assignment_id: string | null;
  assignment_status: string | null;
  access_token: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  latest_report: {
    id: string;
    outcome: string;
    note: string | null;
    hours: number | null;
    created_at: string;
    reporter_name: string;
  } | null;
};

function headers(personId?: string | null, farmId?: string | null) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (personId) h["X-Person-Id"] = personId;
  if (farmId) h["X-Farm-Id"] = farmId;
  return h;
}

async function request<T>(
  path: string,
  options: RequestInit & { personId?: string | null; farmId?: string | null } = {},
): Promise<T> {
  const { personId, farmId, ...init } = options;
  const res = await fetch(path, {
    ...init,
    headers: { ...headers(personId, farmId), ...(init.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  people: () => request<{ people: Person[] }>("/api/people"),
  farms: (personId: string) =>
    request<{ farms: FarmSummary[] }>("/api/farms", { personId }),
  createFarm: (
    personId: string,
    body: {
      name: string;
      type: FarmType;
      managerId?: string | null;
      revenueA?: number;
      revenueB?: number;
      shareNote?: string;
    },
  ) =>
    request<{ id: string }>("/api/farms", {
      method: "POST",
      personId,
      body: JSON.stringify(body),
    }),
  farm: (personId: string, farmId: string) =>
    request<{
      farm: { id: string; name: string; type: FarmType; created_at: string };
      membership: { role_key: string; role_name_fa: string };
      share: {
        revenue_a: number;
        revenue_b: number;
        cost_a: number;
        cost_b: number;
        note: string | null;
        party_a_name: string;
        party_b_name: string | null;
      } | null;
      members: {
        person_id: string;
        name: string;
        role_key: string;
        role_name_fa: string;
      }[];
      canAssign: boolean;
      canManageFarm: boolean;
    }>(`/api/farms/${farmId}`, { personId, farmId }),
  board: (personId: string, farmId: string) =>
    request<{ works: WorkCard[] }>(`/api/farms/${farmId}/board`, {
      personId,
      farmId,
    }),
  farmPeople: (personId: string, farmId: string) =>
    request<{
      people: { id: string; name: string; role_key: string; role_name_fa: string }[];
    }>(`/api/farms/${farmId}/people`, { personId, farmId }),
  createWork: (
    personId: string,
    farmId: string,
    body: {
      title: string;
      originalInstruction?: string;
      placeText?: string;
      dueDate?: string;
      assigneeId: string;
    },
  ) =>
    request<{
      workId: string;
      assignmentId: string;
      accessToken: string;
      workerPath: string;
    }>(`/api/farms/${farmId}/works`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  samples: () =>
    request<{
      samples: { crop: string; title: string; instruction: string }[];
    }>("/api/sample-jobs"),
  worker: (token: string) =>
    request<{
      assignment_id: string;
      assignment_status: string;
      assignee_id: string;
      assignee_name: string;
      work_id: string;
      title: string;
      original_instruction: string | null;
      place_text: string | null;
      due_date: string | null;
      work_status: string;
      farm_id: string;
      farm_name: string;
      farm_type: FarmType;
      latest_report: {
        outcome: string;
        note: string | null;
        hours: number | null;
        created_at: string;
      } | null;
    }>(`/api/worker/${token}`),
  report: (
    token: string,
    body: {
      outcome: "done" | "partial" | "declined";
      note?: string;
      hours?: number | null;
      clientEventId?: string;
    },
  ) =>
    request<{ reportId?: string; clientEventId: string; deduped: boolean }>(
      `/api/worker/${token}/report`,
      { method: "POST", body: JSON.stringify(body) },
    ),
};
