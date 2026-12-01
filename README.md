# سپردن (Sepordan)

Demo farm handoff system for Iran: Persian, RTL, Solar Hijri, multi-farm memberships, configurable roles, materials, task requires, review vs hours, offline outbox, and a scripted AI assistant.

## Run

```bash
npm install
npm install --prefix web
npm install --prefix server
npm run seed --prefix server
npm run dev
```

- Web: http://localhost:5173
- API: http://localhost:8787

## Demo people

| Person | Typical roles |
| --- | --- |
| آقای احمدی | Owner on باغ احمدی and شالیزار |
| سارا | Manager on باغ احمدی; worker on گلخانه |
| ندا | Admin on باغ احمدی (roles/people access) |
| رضا | Worker |
| مجید | Owner on گلخانه؛ worker for mowing on باغ |

## What to try

1. Create a farm — empty name highlights red; manager/admin can be different people.
2. Switch to **ندا** on باغ احمدی → **نقش‌ها** / **افراد**.
3. **سپردن** a job with a reviewer and a requires edge.
4. **مواد** — planned purchase → confirm arrival → Reza collects 2 bags.
5. **دستیار** — paste the six-bag orchard sentence; answer Sara’s clarification.
6. Open a worker `/w/...` link; reports queue offline and flush when back online.
7. Parallel seeded jobs: mowing two blocks + greenhouse irrigation (no crop-specific code).

Authentication is intentionally a demo person switcher.
