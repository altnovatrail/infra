# What changes for whoever runs a copy

For the owner of a self-hosted copy ([SELF-HOSTING.md](SELF-HOSTING.md)): what to know and what to do when you take a newer `main` of this repository into your fork. infra has no releases and no version numbers. A step is named by the date of its merge into `main` and by its pull request, and the newest is at the top. It names only what a copy's owner sees or does. The rest is in the merged pull requests, and what the platform's services change is in the releases of [`api`](https://github.com/altnovatrail/api/releases) and [`app`](https://github.com/altnovatrail/app/releases).

**How to take a newer `main`:**

1. Find the last step your fork already holds, and read from it upwards: do the steps from the older to the newer.
2. Keep your own `tofu/production.auto.tfvars`, `tofu/backend.hcl`, `tofu/ci.env` and `deploy/production/`. In `deploy/production.json` take the platform's `release`, `binary` and `dockerfile` of `api` and `release` and `archive` of `app`, and keep your own sum of `deployment.json`, your own rung and your own block `ios`, or none.
3. A step that says **run `just bootstrap` first** needs it before you merge, with the same addresses as before ([Bootstrap](SELF-HOSTING.md#4-bootstrap)).
4. Several steps may go in one merge, but `api` only goes up: the deployment refuses a release lower than the one that serves.

## Next

- **The list may name an app for iOS**, in the new block `ios` of `deploy/production.json`: its Bundle ID, its name and the ID of Google's client of the type iOS. The platform's list now names the platform's app: leave that block out of yours. A list without it stays right.
- **The deployment builds an app for iOS of your own**, if you want one: once the block `ios` names a release of `app`, it builds the app under your name, signs it with your Apple certificate and sends it to TestFlight. It takes a paid membership at Apple, the environment `production-ios` and six secrets ([An app for iOS of your own](SELF-HOSTING.md#15-an-app-for-ios-of-your-own)). Without the block nothing changes for you: the two new jobs of **Deploy** are skipped.

## 2026-12-25 — a report of a task mails you, and a wrong task is stopped at once ([#186](https://github.com/altnovatrail/infra/pull/186))

- **An adult's report of a task mails the operator**, if you named one, and a new job, `api-tasks`, lists the reports and stops a wrong task at once, with no release. The job is yours to run, by hand: [A task that is wrong](SELF-HOSTING.md#14-a-task-that-is-wrong).
- **Take this step together with the `api` its `deploy/production.json` names**: an older `api` has no command `tasks`, and the job would fail. Nothing runs it by itself.
- If you set your own `api_jobs`, add `tasks` to it as `tofu/variables.tf` has it by default. The step needs no `just bootstrap`, no new secret and no new right.

## 2026-12-24 — a plan that deletes stops, and the requests about data ([#183](https://github.com/altnovatrail/infra/pull/183))

- **Run `just bootstrap` first.** Your operator's bucket gets a rule that erases what lies under `requests/` 365 days after it is written: the log of the requests about data.
- **A deployment no longer deletes by itself.** The job `Configuration` stops, with nothing applied, when its plan would delete or replace anything of your project, and names each. To let it, run `Deploy` by hand with **destroy** chosen, and with **api** too when the service or a job of `api` is replaced ([First apply](SELF-HOSTING.md#6-first-apply)). Without GitHub Actions it is `just ci-tf-apply true`.
- **Before you raise `api` above v0.1.107:** its migrations stop while the table `consent_forms` of the database `api` names a scan of a parent's form. Nothing has written there since `api` v0.1.103. `SELECT count(*) FROM consent_forms;` in your database must say 0. If it does not, erase each scan in its bucket and then its row.
- [DATA-REQUESTS.md](DATA-REQUESTS.md) is new, the procedure for a person's request about their data, and part 2 of [BREACH.md](BREACH.md) is written anew. The deadlines and the letters of both are the platform's: bring yours in line with your own laws and privacy policy.

## 2026-12-23 — every model admitted by a measurement ([#182](https://github.com/altnovatrail/infra/pull/182))

- **If your rung is `author`,** take `api` v0.1.107 or v0.1.108 and stay there until a step here names a later one, or set the rung to `full`. The releases from v0.1.60 to v0.1.106, and those after v0.1.108, also admit, at `author`, models that no eval has admitted, by the word of the platform's author, which was given for the platform's own deployment.
- The platform's `api_anthropic_key_version` is now `"2"`. It is a version of the platform's secret: keep your own.

## 2026-12-17 — no bucket for the scans of consent forms ([#177](https://github.com/altnovatrail/infra/pull/177))

`api` from v0.1.103 keeps no scan of a parent's form: a parent's consent is the owner's mark.

- **Take this step together with `api` v0.1.103 or later**: an older one has nowhere to put a scan once the configuration stops naming the bucket.
- Take `consent_forms_bucket` out of `tofu/production.auto.tfvars`, and `consent_forms` out of your `api_jobs`, if you set them.
- `BOOTSTRAP_OPERATOR` is no longer read: `just bootstrap` takes two addresses.
- Nothing is deleted for you. The old bucket, the custom role `consentFormsWriter` and its binding stay until you delete them. Look at what the bucket holds first.

## 2026-12-15 — recipes that raise the list ([#176](https://github.com/altnovatrail/infra/pull/176))

- `just pin-api <tag> <folder>` and `just pin-app <tag> <folder>` write a release into `deploy/production.json` from its files in the folder and check the list. Editing by hand still works.

## 2026-12-12 — a site of its own for the widgets ([#171](https://github.com/altnovatrail/infra/pull/171))

- **Your project ID must be 22 characters at most**, since the site is `<project_id>-widgets`. The configuration refuses a longer one, and a project's ID cannot change: such a copy stays before this step, or moves to a new project.
- `deploy/production/deployment.json` is of format 2, with the new field `widgets`, the output `widgets_url` of your configuration ([Your list](SELF-HOSTING.md#8-your-list)). Write it, and its new sum in the list, in the same merge as `app` v0.1.78 or later. An older `app` reads format 1 alone.
- `Deploy` has a new job, `widgets`, in the environment `production-hosting`, before `api` and `app`.

## 2026-12-12 — two modules left the catalog ([#170](https://github.com/altnovatrail/infra/pull/170))

- Take `novatrail/olympiad-math` and `novatrail/english-essays` out of `api_catalog_modules`, if you name them: `api` from v0.1.96 does not hold them, and its check stops the deployment on an ID it does not know.

## 2026-11-28 — handwriting read by one model by default ([#155](https://github.com/altnovatrail/infra/pull/155))

- The default of `api_reading_mode` is `single`, one reading by one model, no longer `pair`. To keep two readers, write `api_reading_mode = "pair"`.

## 2026-11-24 — longer requests to `api` ([#145](https://github.com/altnovatrail/infra/pull/145))

- The default of `api_request_timeout` is `330s`, no longer `120s`, for the check of a task from paper. If you set a value of your own, raise it.

## 2026-11-17 — learners under 18, and Google's security letters ([#115](https://github.com/altnovatrail/infra/pull/115), [#106](https://github.com/altnovatrail/infra/pull/106))

- Facts for a learner under 18 in `facts.json` need the rung `full`: the check refuses them at `author`.
- **Run `just bootstrap` first** (#106): the configuration's identity gets a role it needs. `TF_VAR_operator_email` then also becomes your project's contact for Google's security notifications, in place of whoever got them before.

## 2026-11-16 — platform AI, and legal texts of your own ([#92](https://github.com/altnovatrail/infra/pull/92), [#98](https://github.com/altnovatrail/infra/pull/98), [#89](https://github.com/altnovatrail/infra/pull/89), [#100](https://github.com/altnovatrail/infra/pull/100), [#101](https://github.com/altnovatrail/infra/pull/101))

- New values, each optional: `api_admission_rung`, `api_catalog_modules`, `api_anthropic_key_version` and `api_reading_mode`. Left out, your copy has no key of Anthropic, and so no platform AI.
- The rung of the list must equal `api_admission_rung`.
- `deploy/production/legal/` may hold your own legal texts, which `api` gives in place of the platform's.
- **Run `just bootstrap` first** (#100): files under `eval-set/samples/` of the operator's bucket are erased after 12 months.
- The reads of your secrets are now in your logs, with the reader's email and IP address.

## 2026-11-13 — the operator's bucket ([#69](https://github.com/altnovatrail/infra/pull/69), [#72](https://github.com/altnovatrail/infra/pull/72))

- `operator_bucket` is a new value, and a required one; so was `consent_forms_bucket`, until 2026-12-17. **Run `just bootstrap` first**, with the addresses of the organizers in the environment.
- A job by the clock in `api_jobs` runs every day and takes 3000s at most. The alerts mail you when one did not run.

## 2026-11-12 — the first deployment

What a copy set up by [SELF-HOSTING.md](SELF-HOSTING.md) starts from. Earlier commits were never deployed.
