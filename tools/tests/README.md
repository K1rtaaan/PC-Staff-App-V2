# PCR Staff App tests (3.0)

Browser tests use `playwright-core` + Google Chrome against a local static server of `public/`:

```bash
cd public && python3 -m http.server 8765 &      # app under test (demo mode is used: ?demo=1)
cd tools/tests && npm i playwright-core@1.47   # once (or set NODE_PATH to an existing install)
node backend-unit.js                            # Code.gs / Speed.gs / V3.gs rules (no network, no Sheet)
node meal-reports-unit.js                       # 3.9.2 Management Meal Reports: recipients (max 10), windows, custom dates/filters, Bula/Vinaka
node ops393-unit.js                             # 3.9.3 archive cutoff, email typos, test accounts, roster placeholders, Friday HOD reminders
node kitchen-checkoff-unit.js                   # Live Check-Off trial: auth, served/undo/waitlist, walk-ins, counters, meal reports
node v3flows.js                                 # 3.0 end-to-end flows (SHOTS=dir for screenshots)
node test3.js http://127.0.0.1:8765/ local      # 2.x regression (52 checks)
node v3smoke.js                                 # every screen per role at 390px
node queue.js http://127.0.0.1:8765/ local      # offline queue
node archive.js http://127.0.0.1:8765/          # archive old rows (password prompt)
node offreload.js http://127.0.0.1:8765/        # offline reload
node apicount.js http://127.0.0.1:8765/ local   # API calls on boot
node bootfail.js                                # boot retry
node swupdate3.js                               # needs a copy of public/ served on :8766 at /tmp/swtest
node r3shots.js http://127.0.0.1:8765/ <outDir> # 3.0 review screenshots + checks
BASE=http://127.0.0.1:8765/ node r301race.js    # 3.0.1: leave a page while it loads — no console errors, no repaint
BASE=http://127.0.0.1:8765/ node r301code.js    # 3.0.1: superadmin code box on top of Edit user (cancel / wrong / right code)
node a31-backend.js                              # 3.1.0: superadmin block, admin log, revert owner, one-time notice (VM)
BASE=http://127.0.0.1:8765/ node r310flows.js   # 3.1.0: same in the demo browser
node a33-push.js                                 # 3.2.0: Web Push (VAPID keys/JWT, subscribe, inbox, events, reminders, cleanup) (VM)
node a34-admin.js                                # 3.2.0: admin tools + codes, one-time migration / role changes, About image (VM)
BASE=http://127.0.0.1:8765/ node r320flows.js   # 3.2.0/3.2.1: footer About button (no Made-by pill), admin Overview / System tools / delete, About image (demo browser)
```

No test calls the live Apps Script backend or writes to the Sheet.

## TEST environment (3.0, branch `test-env-3.0`)

Separate TEST Apps Script project ("PCR Staff App V2 TEST", script 100hS6INHT5baDuTnbGqBP2TjRp3u8OcvMOT4pmehxSyPq6XdmTK4wDHj),
its own NEW empty Google Sheet (made by `setupTestEnvironment()`), and a TEST site in the separate repo
K1rtaaan/PC-Staff-App-V2-Test (https://k1rtaaan.github.io/PC-Staff-App-V2-Test/). Live is never touched.

```bash
python3 tools/test-env/make-test-backend.py /workspace/pcr-test-backend    # folder holds the TEST .clasp.json; password from /workspace/test-env-accounts.txt
(cd /workspace/pcr-test-backend && clasp push -f && clasp deploy -i <TEST deployment id> -d "...")
python3 tools/test-env/make-test-site.py /workspace/pcr-test-site TEST_SCRIPT_URL   # then commit + push that repo
tools/test-env/run-e2e.sh [shotDir]                                          # emulator (TEST backend code, in-memory sheet, captured mail)
node tools/test-env/smoke-test-env.js https://k1rtaaan.github.io/PC-Staff-App-V2-Test/ [shotDir]   # real TEST deployment
node tools/test-env/r330-test-env.js https://k1rtaaan.github.io/PC-Staff-App-V2-Test/ [shotDir]   # 3.3.0: meals sub-tabs, chef feedback, resort boat (PCE) request → HOD → confirm → manifest (also works on the emulator site)
```

TEST build differences: SHEET_ID from Script Property TEST_SHEET_ID (refuses the live id), version `x.y.z-test`, Brevo disabled,
all mail to non-test addresses redirected to pcrstaffapp+t-mail@gmail.com with a [TEST] prefix, TEST superadmin,
separate Drive folder for summary PDFs. `gas-emulator.js` never reads the real live sheet: its "live" sheet is a frozen fake.
