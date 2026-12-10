export type FarmType =
  | "orchard"
  | "rice"
  | "wheat"
  | "vegetable"
  | "greenhouse"
  | "mixed";

export type FarmStatusState =
  | "not_started"
  | "in_progress"
  | "done"
  | "skipped";

export type FarmStatus = {
  id: string;
  farm_id: string;
  key: string | null;
  title: string;
  sort_order: number;
  state: FarmStatusState;
  progress_pct: number;
  note: string | null;
  created_at: string;
  updated_at: string;
  work_count: number;
};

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
  ready: boolean;
  blockedBy: Array<{
    requiredWorkId: string;
    requiredTitle: string;
    requiredEvent: string;
  }>;
  assignments: Array<{
    id: string;
    role_kind: string;
    status: string;
    access_token: string;
    assignee_id: string;
    assignee_name: string;
  }>;
  latest_report: {
    id: string;
    outcome: string;
    note: string | null;
    hours: number | null;
    created_at: string;
    reporter_name: string;
  } | null;
  latest_review: {
    decision: string;
    note: string | null;
    created_at: string;
    reviewer_name: string;
  } | null;
  latest_hours_decision: { decision: string; note: string | null } | null;
  requirements: Array<{
    required_work_id: string;
    required_event: string;
    required_title: string;
  }>;
};

function headers() {
  return { "Content-Type": "application/json" };
}

async function request<T>(
  path: string,
  options: RequestInit & { personId?: string | null; farmId?: string | null } = {},
): Promise<T> {
  const { personId: _personId, farmId: _farmId, ...init } = options;
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: "include",
      headers: { ...headers(), ...(init.headers || {}) },
    });
  } catch {
    throw new Error(
      "اتصال به سرور برقرار نشد. مطمئن شوید npm run dev در حال اجراست.",
    );
  }
  const body = await res.json().catch(() => ({} as Record<string, unknown>));
  if (!res.ok) {
    const offline =
      res.status === 502 || res.status === 503 || res.status === 504;
    const message = offline
      ? "اتصال به سرور برقرار نشد. مطمئن شوید npm run dev در حال اجراست."
      : (typeof body.error === "string" && body.error) || `HTTP ${res.status}`;
    const err = new Error(message) as Error & {
      field?: string;
      status?: number;
      body?: unknown;
    };
    err.field = typeof body.field === "string" ? body.field : undefined;
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body as T;
}

export type MyTaskGroup = {
  farmId: string;
  farmName: string;
  farmType: FarmType;
  tasks: Array<{
    assignment_id: string;
    assignment_status: string;
    role_kind: string;
    access_token: string;
    assigned_at: string;
    work_id: string;
    title: string;
    place_text: string | null;
    due_date: string | null;
    work_status: string;
  }>;
};

export const api = {
  me: () =>
    request<{
      person: Person | null;
      demoLogin: boolean;
    }>("/api/auth/me"),
  demoAccounts: () =>
    request<{ people: Person[]; demoLogin: boolean }>("/api/auth/demo-accounts"),
  login: (personId: string) =>
    request<{ person: Person; demoLogin: boolean }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ personId }),
    }),
  logout: () =>
    request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  people: () => request<{ people: Person[] }>("/api/people"),
  myTasks: (personId: string) =>
    request<{ groups: MyTaskGroup[] }>("/api/my-tasks", { personId }),
  createPerson: (name: string, phone?: string) =>
    request<{ id: string }>("/api/people", {
      method: "POST",
      body: JSON.stringify({ name, phone }),
    }),
  meta: () =>
    request<{
      permissions: { key: string; label: string }[];
      requiredEvents: string[];
      demoLogin: boolean;
    }>("/api/meta"),
  revokeAssignment: (
    personId: string,
    farmId: string,
    assignmentId: string,
  ) =>
    request<{ ok: boolean }>(
      `/api/farms/${farmId}/assignments/${assignmentId}/revoke`,
      { method: "POST", personId, farmId },
    ),
  farms: (personId: string) =>
    request<{ farms: FarmSummary[] }>("/api/farms", { personId }),
  createFarm: (
    personId: string,
    body: {
      name: string;
      type: FarmType;
      managerId?: string | null;
      adminId?: string | null;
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
        note: string | null;
        party_a_name: string;
        party_b_name: string | null;
      } | null;
      members: {
        person_id: string;
        name: string;
        role_key: string;
        role_name_fa: string;
        role_id: string;
      }[];
      roles: { id: string; key: string; name_fa: string; is_system: number }[];
      permissions: string[];
      ai: { level: string; external_requires_approval: number } | null;
      canAssign: boolean;
      canManageFarm: boolean;
      canManageRoles: boolean;
      canManagePeople: boolean;
      canReview: boolean;
      canApproveHours: boolean;
      canMoveMaterials: boolean;
    }>(`/api/farms/${farmId}`, { personId, farmId }),
  board: (personId: string, farmId: string) =>
    request<{ works: WorkCard[] }>(`/api/farms/${farmId}/board`, {
      personId,
      farmId,
    }),
  farmPeople: (personId: string, farmId: string) =>
    request<{
      people: {
        id: string;
        name: string;
        role_key: string;
        role_name_fa: string;
        role_id: string;
      }[];
    }>(`/api/farms/${farmId}/people`, { personId, farmId }),
  roles: (personId: string, farmId: string) =>
    request<{
      roles: {
        id: string;
        key: string;
        name_fa: string;
        is_system: number;
        permissions: string[];
      }[];
      catalog: { key: string; label: string }[];
    }>(`/api/farms/${farmId}/roles`, { personId, farmId }),
  createRole: (
    personId: string,
    farmId: string,
    body: { name_fa: string; permissions: string[] },
  ) =>
    request<{ id: string }>(`/api/farms/${farmId}/roles`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  updateRole: (
    personId: string,
    farmId: string,
    roleId: string,
    body: { name_fa?: string; permissions?: string[] },
  ) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}/roles/${roleId}`, {
      method: "PUT",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  setMember: (
    personId: string,
    farmId: string,
    body: { personId: string; roleId: string },
  ) =>
    request<{ id: string }>(`/api/farms/${farmId}/members`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  invites: (personId: string, farmId: string) =>
    request<{
      invites: Array<{
        id: string;
        name: string;
        phone: string | null;
        status: string;
        role_name_fa: string;
        role_key: string;
        invited_by_name: string;
        created_at: string;
        expires_at: string;
        token: string;
      }>;
    }>(`/api/farms/${farmId}/invites`, { personId, farmId }),
  invite: (
    personId: string,
    farmId: string,
    body: { name: string; phone?: string; roleKey?: string },
  ) =>
    request<{
      id: string;
      token: string;
      name: string;
      roleKey: string;
      roleNameFa: string;
      farmName: string;
      status: string;
      joinPath: string;
      inviteHint?: string;
    }>(`/api/farms/${farmId}/invites`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  revokeInvite: (personId: string, farmId: string, inviteId: string) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}/invites/${inviteId}/revoke`, {
      method: "POST",
      personId,
      farmId,
    }),
  getInvite: (token: string) =>
    request<{
      name: string;
      phone: string | null;
      status: string;
      farmName: string;
      farmType: FarmType;
      roleNameFa: string;
      roleKey: string;
      expiresAt: string;
    }>(`/api/invites/${token}`),
  acceptInvite: (token: string, body?: { name?: string; phone?: string }) =>
    request<{
      personId: string;
      farm: { id: string; name: string; type: FarmType };
      joinPath: string;
    }>(`/api/invites/${token}/accept`, {
      method: "POST",
      body: JSON.stringify(body || {}),
    }),
  signup: (body: { name: string; phone?: string }) =>
    request<{ personId: string; name: string; existing: boolean }>("/api/signup", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  farmStatuses: (personId: string, farmId: string) =>
    request<{ statuses: FarmStatus[]; canEdit: boolean }>(
      `/api/farms/${farmId}/statuses`,
      { personId, farmId },
    ),
  createFarmStatus: (personId: string, farmId: string, title: string) =>
    request<{ id: string }>(`/api/farms/${farmId}/statuses`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify({ title }),
    }),
  updateFarmStatus: (
    personId: string,
    farmId: string,
    statusId: string,
    body: {
      title?: string;
      state?: FarmStatusState;
      progressPct?: number;
      note?: string | null;
      sortOrder?: number;
    },
  ) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}/statuses/${statusId}`, {
      method: "PUT",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  deleteFarmStatus: (personId: string, farmId: string, statusId: string) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}/statuses/${statusId}`, {
      method: "DELETE",
      personId,
      farmId,
    }),
  createWork: (
    personId: string,
    farmId: string,
    body: {
      title: string;
      originalInstruction?: string;
      placeText?: string;
      dueDate?: string;
      assigneeId?: string;
      reviewerId?: string;
      hoursApproverId?: string;
      farmStatusId?: string | null;
      requires?: Array<{ requiredWorkId: string; requiredEvent: string }>;
    },
  ) =>
    request<{
      workId: string;
      workerPath: string | null;
      reviewPath: string | null;
      accessToken: string | null;
    }>(`/api/farms/${farmId}/works`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  getWork: (personId: string, farmId: string, workId: string) =>
    request<{
      work: {
        id: string;
        title: string;
        original_instruction: string | null;
        place_text: string | null;
        due_date: string | null;
        status: string;
        created_at: string;
      };
      assignments: Array<{
        id: string;
        role_kind: string;
        status: string;
        access_token: string;
        assignee_id: string;
        assignee_name: string;
      }>;
      reports: Array<{
        id: string;
        outcome: string;
        note: string | null;
        hours: number | null;
        created_at: string;
        reporter_name: string;
      }>;
      reviews: Array<{
        decision: string;
        note: string | null;
        created_at: string;
        reviewer_name: string;
      }>;
      requirements: Array<{
        required_work_id: string;
        required_event: string;
        required_title: string;
      }>;
      ready: boolean;
      blockedBy: Array<{
        requiredWorkId: string;
        requiredTitle: string;
        requiredEvent: string;
      }>;
      canEdit: boolean;
    }>(`/api/farms/${farmId}/works/${workId}`, { personId, farmId }),
  updateWork: (
    personId: string,
    farmId: string,
    workId: string,
    body: {
      title?: string;
      originalInstruction?: string;
      placeText?: string | null;
      dueDate?: string | null;
      status?: string;
      assigneeId?: string | null;
      reviewerId?: string | null;
    },
  ) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}/works/${workId}`, {
      method: "PUT",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  deleteWork: (personId: string, farmId: string, workId: string) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}/works/${workId}`, {
      method: "DELETE",
      personId,
      farmId,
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
      role_kind: string;
      work_id: string;
      title: string;
      original_instruction: string | null;
      place_text: string | null;
      due_date: string | null;
      work_status: string;
      farm_id: string;
      farm_name: string;
      farm_type: FarmType;
      ready: boolean;
      blockedBy: Array<{ requiredTitle: string; requiredEvent: string }>;
      latest_report: {
        outcome: string;
        note: string | null;
        hours: number | null;
        created_at: string;
      } | null;
      latest_review: {
        decision: string;
        note: string | null;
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
  review: (
    token: string,
    body: {
      decision: "approved" | "returned";
      note?: string;
      clientEventId?: string;
    },
  ) =>
    request<{ id?: string; clientEventId: string; deduped: boolean }>(
      `/api/worker/${token}/review`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  decideHours: (
    personId: string,
    farmId: string,
    reportId: string,
    decision: "approved" | "rejected",
    note?: string,
  ) =>
    request<{ id: string }>(`/api/farms/${farmId}/hours/${reportId}/decide`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify({ decision, note }),
    }),
  materials: (personId: string, farmId: string) =>
    request<{
      lots: Array<{
        id: string;
        name: string;
        unit: string;
        planned_qty: number;
        status: string;
        place_text: string | null;
        on_hand_at_place: number;
        custody: Array<{ name: string; qty: number }>;
      }>;
    }>(`/api/farms/${farmId}/materials`, { personId, farmId }),
  createMaterial: (
    personId: string,
    farmId: string,
    body: { name: string; unit: string; plannedQty: number; placeText?: string },
  ) =>
    request<{ id: string }>(`/api/farms/${farmId}/materials`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  moveMaterial: (
    personId: string,
    farmId: string,
    lotId: string,
    body: {
      kind: "arrive" | "collect" | "deliver" | "apply";
      qty: number;
      fromPlace?: string;
      toPlace?: string;
      custodianId?: string;
      note?: string;
      clientEventId?: string;
    },
  ) =>
    request<{ id?: string; clientEventId: string; deduped: boolean }>(
      `/api/farms/${farmId}/materials/${lotId}/move`,
      { method: "POST", personId, farmId, body: JSON.stringify(body) },
    ),
  aiInterpret: (
    personId: string,
    farmId: string,
    body: { text: string; clarify?: string },
  ) =>
    request<{
      simulated: boolean;
      original: string;
      question?: string;
      options?: { id: string; label: string }[];
      created?: Record<string, unknown>;
      suggestion?: { title: string; needsAssignee: boolean };
      inferredDateLabel?: string;
    }>(`/api/farms/${farmId}/ai/interpret`, {
      method: "POST",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
  setAiPermission: (
    personId: string,
    farmId: string,
    body: { level: string; externalRequiresApproval?: boolean },
  ) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}/ai-permission`, {
      method: "PUT",
      personId,
      farmId,
      body: JSON.stringify(body),
    }),
};
