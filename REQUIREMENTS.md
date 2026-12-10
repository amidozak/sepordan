# Requirements log

## 2026-12-10 — Farm Status home

### Requirement
Replace the farm landing (works board) with a **وضعیت** (Status) home for the selected farm. Show crop/season statuses for the farm; allow add/delete; support partial progress (e.g. harvest in progress with %). From a status, create a task via **ایجاد کار** (same as assign/سپردن). Prefill typical stages for rice, wheat, orchard, vegetable, greenhouse — including **water/irrigation** and other care statuses (fertilizer, pest, weather). UI in Persian.

### Why
Managers need a season overview before the task board. Crop stages (کاشت، داشت، برداشت، …) are the natural home; tasks hang off those stages.

### Test plan
1. Open a farm → lands on `/farm/:id/status` with prefilled stages for that farm type.
2. Change a status to «در حال انجام» and set percentage; mark another «انجام شد».
3. Add a custom status; delete a custom (or unused) status.
4. From a status, tap **ایجاد کار** → assign form opens (same create-work API); task appears on کارها.
5. Menu shows وضعیت | کارها | ایجاد کار | افراد | ادمین; سپردن label removed from primary create action.
6. New farm of type گندم/شالی gets the matching preset list.
