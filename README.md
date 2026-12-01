# سپردن (Sepordan)

Farm handoff demo for Iran: Persian, RTL, Solar Hijri display, farm-type logos, multi-farm memberships, and a complete job handoff without login.

## Increment 1

- Create a farm and choose its type (باغ، شالی، صیفی، گلخانه، مختلط) → logo + theme
- Seeded editable roles (owner, manager, worker, …) with permission checks
- Owner–manager share ratio on the farm
- Demo person + farm switcher (no authentication yet)
- Assign a job in the farmer’s words and share a scoped worker link
- Worker reports done / partial / declined with optional hours
- Farmer/manager sees the report on the board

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

Demo people: آقای احمدی، سارا، رضا، مجید.
