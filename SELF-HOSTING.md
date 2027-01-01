# Self-hosting NovaTrail

This guide takes you from an empty Google Cloud account to your own copy of the NovaTrail platform, ready to deploy. It uses the same code the platform uses, with your own values. Why things are built the way they are is in [docs/architecture.md](docs/architecture.md) and [docs/decisions.md](docs/decisions.md). This guide links to them only for the reasons behind a step. To run the whole platform from source on one machine, with no copy at all, go to [Running the whole platform on one machine](#12-running-the-whole-platform-on-one-machine). An organizer who gives an upload link to the operator's bucket goes to [Upload links to the operator's bucket](#13-upload-links-to-the-operators-bucket). When an adult reports a task, or you find one that is wrong, go to [A task that is wrong](#14-a-task-that-is-wrong).

> **Status, 2026-11-17.** Everything up to and including [Deploying](#9-deploying) has run on the platform's own project (`novatrail`), whose first deployment went on 2026-11-12, and is held by tests on a copy's values, except the steps the guide marks as not run or not checked. The local run is checked against the author's first run from source, on 2026-11-12. The upload links are held by tests on a stand-in for `gcloud`, and ran on the platform's project from 2026-11-13 to 2026-11-15: a page of the tool took uploads and was refused after 12 hours, and `time`, `withdraw` and `untimed` did what that part of the guide says; on 2026-11-17 a page already signed was refused at once when its upload role was taken, and uploaded again when the role came back; no link has gone to an adult yet. [A task that is wrong](#14-a-task-that-is-wrong) is written from the code and has not run on the project yet.

## 1. What a copy is

A copy runs the same releases of `api` and `app` as the platform. They are downloaded from `altnovatrail`'s GitHub releases and accepted by `spec`'s `release-verify`, on infrastructure this repository describes. Everything that differs lives in files you own:

- `tofu/production.auto.tfvars` holds your project, region, budget, pool and repository.
- `tofu/backend.hcl` holds the bucket that keeps the configuration's state.
- `tofu/ci.env` holds the two lines `bootstrap.sh` prints.
- The `deploy/` directory holds your list of releases, your `/deployment.json`, your deployment facts and, if you have them, your own legal texts.

The full table of what a copy sets and what every copy shares is in [docs/architecture.md](docs/architecture.md#35-self-hosting-and-the-local-run). Nothing of the platform's own deployment reaches a copy: no project, region, pool or repository number. `tofu/tests/copy.tftest.hcl` and the copy tests of `tofu/tests/bootstrap.test.mjs` and `tools/deploy/test/` hold that. The name NovaTrail does reach a copy, on purpose: it is the display name of the project `bootstrap.sh` makes, and Hosting's versions carry the label `deployment-tool: novatrail-infra`.

**The main path is a fork of this repository with GitHub Actions**, which is how the platform runs. Every merge to `main` applies the configuration and deploys what changed, as the limited identity `infra-config`. [Without GitHub Actions](#10-without-github-actions) covers the other path.

**When the platform moves on.** [CHANGELOG.md](CHANGELOG.md) says, step by step, what you must know or do when you take a newer `main` of this repository into your fork. Read it before you merge one.

## 2. Before you start

You need:

- **A Google Cloud billing account.** Firebase calls a project with billing the Blaze plan. Before the first deployment the project should cost close to nothing. Its secrets have no versions, no service runs, and the rest stays within free tiers. Your budget alert ([Your values](#3-your-values)) mails you when it doesn't. The prices, as read on 2026-11-09 — check them again on the providers' pages:
  - IAM and Workload Identity Federation: "All use of Identity and Access Management API is free of charge" ([IAM pricing](https://cloud.google.com/iam/pricing)).
  - Secret Manager: 6 active versions a month free, then $0.000082192 an hour per version ([pricing](https://cloud.google.com/secret-manager/pricing)).
  - Cloud Logging: the first 50 GiB a project a month free. Alerting: "$0.35 per month for each metric reference in an alerting policy", not charged until September 1, 2027 ([pricing](https://cloud.google.com/stackdriver/pricing)).
  - Identity Platform: up to 50,000 monthly active users free ([pricing](https://cloud.google.com/identity-platform/pricing)).
  - Firebase Hosting: 10 GB stored and 360 MB a day served free ([pricing](https://firebase.google.com/pricing)).
  - Artifact Registry: 0.5 GiB free ([pricing](https://cloud.google.com/artifact-registry/pricing)).
  - The state bucket is a few kilobytes in Cloud Storage ([pricing](https://cloud.google.com/storage/pricing)). The operator's bucket holds sample files and the scans of their forms, megabytes: Standard storage in `us-east4` is $0.023 per GiB a month, and the free tier covers only `us-west1`, `us-central1` and `us-east1`, as read on 2026-11-13.
  - Once deployed, NovaTrail's own copy, with two learners and the daily `sweep`, cost about a cent a day in Google Cloud in November 2026, and its database stayed within Neon's Free plan, about 8.5 of its 100 CU-hours a month.
- **A Google account that may create projects and link them to that billing account.**
- **A fork of this repository on GitHub**, with Actions turned on, cloned with `--recurse-submodules`.
- **The devcontainer.** Open the clone in VS Code and choose "Reopen in Container". It has OpenTofu, `just`, Node and the checks at the versions this repository pins.
- **The Google Cloud CLI.** The container does not include it. Install the pinned version, checked against its sha256, outside the repository:

  ```bash
  tools/ci/install.sh "$HOME/.cache/infra-tools" gcloud
  export PATH="$HOME/.cache/infra-tools/google-cloud-sdk/bin:$PATH"
  gcloud auth login --no-launch-browser
  ```

If your billing account is a free trial, upgrade it to a paid account before the trial ends. Google says: "If you don't upgrade to a Paid billing account before 90 days pass or if you spend the $300 in free credit, then your Free Trial billing account will be closed and all of its associated projects and resources will be stopped" ([Free Trial](https://cloud.google.com/free/docs/free-cloud-features), read 2026-11-09). Upgrading early costs nothing: "Your remaining credit is available for use on products and services covered by the Free Trial, but they must be consumed within the original 90 days period from your sign-up date" ([Free Trial](https://docs.cloud.google.com/free/docs/free-cloud-features), read 2026-11-15).

## 3. Your values

Your fork carries the platform's own `tofu/production.auto.tfvars`, `tofu/backend.hcl` and `tofu/ci.env`. **Replace all three** with yours in your first commit. Keep none of the platform's values: not its `api_image`, an image in the platform's own registry, nor `api_serving`, nor `eval_github_subject_prefixes`, nor the values of its platform AI — `api_admission_rung`, `api_catalog_modules`, `api_reading_mode` and `api_anthropic_key_version`, a version of a secret your project does not hold —, nor `api_shell_origins`, unless your copy has an app for iOS of its own ([Your list](#8-your-list)). Until then, a push to your `main` runs `Deploy` against the platform's project, and it fails to sign in: the platform's pool admits only the platform's repository.

Write `tofu/production.auto.tfvars`. It is committed: nothing in it is a secret.

```hcl
project_id = "acme-learning-1"
region     = "europe-west3"

budget_amount   = "20"
budget_currency = "EUR"

workload_identity_pool_id  = "acme-ci"
github_oidc_subject_prefix = "repo:acme@555/platform@777"

operator_bucket = "acme-learning-1-operator"
```

- **`project_id`** — your new project's ID: 6 to 22 lowercase letters, digits and hyphens, starting with a letter and not ending with a hyphen. It is permanent, and it names your app's address `https://<project_id>.web.app`, its sign-in domain `<project_id>.firebaseapp.com` and your widgets' domain `https://<project_id>-widgets.web.app`. Google allows a project ID of 30 characters, but a Hosting site's ID is 30 characters at most too, and the widgets' site adds `-widgets`: the configuration refuses a longer ID.
- **`region`** — where everything regional lives: the services and jobs, the schedule of `sweep`, the images, the secrets' replicas, the logs and the traces. The platform's region is `us-east4`, chosen for its learners. Yours is yours.
- **`budget_amount`, `budget_currency`** — a monthly spend alert, in whole units of your billing account's own currency. It is an alert, not a cap. `bootstrap.sh` refuses a currency other than the account's. It counts your charges before any credit but the free tier's, so a free trial's credit does not hide them.
- **`workload_identity_pool_id`** — the federated pool your GitHub Actions sign in through: 4 to 32 lowercase letters, digits and hyphens, and not `github-eval`.
- **`github_oidc_subject_prefix`** — how GitHub begins the subject of your fork's tokens. Print it with:

  ```bash
  gh api repos/<owner>/<fork>/actions/oidc/customization/sub --jq .sub_claim_prefix
  ```

  It must read `repo:<owner>@<owner's number>/<repository>@<repository's number>`, and the pool admits tokens of these two numbers alone. If it prints another form, your repository does not put the numbers into its tokens' subject. GitHub's documentation on OIDC subject claims says how to turn that on; this guide has not checked the steps.
- **`deploy_environment`, `hosting_environment`** — optional. They name the GitHub environments of api's deployment and of app's publisher, `production` and `production-hosting` by default. The configuration's own environment is always `production-config`.
- **`operator_bucket`** — the private bucket `bootstrap.sh` makes in your region, where the organizers get the files of the samples page and the scans of their forms by an upload link. Bucket names are global, so pick a name nobody else has, and not the state bucket's.
- **`eval_github_subject_prefixes`** — leave it out. The platform's keys for eval are the platform's own. A copy has none.

The other variables of `tofu/variables.tf` have defaults that fit a small copy.

Write `tofu/backend.hcl`. `bootstrap.sh` makes the bucket under this name, and bucket names are global, so pick one nobody else has:

```hcl
bucket = "acme-learning-1-state"
prefix = "tofu"
```

## 4. Bootstrap

`tofu/bootstrap.sh` makes once, with your own rights, what the configuration cannot make for itself:

- the project and its link to the billing account;
- the state bucket, versioned, in your region;
- the federated pool and its GitHub provider;
- the identity the configuration is applied as, `infra-config`, with exactly its roles;
- five custom roles: three the configuration grants, two the operator's bucket's policy grants;
- the operator's bucket, in your region, of the class Standard, with uniform access, public access prevention enforced, no soft delete, no object versions and no CORS, with its lifecycle rules, which erase the files by their periods;
- the two service accounts an upload link is signed as, `upload-measure` and `upload-eval-set`, each lent to its own organizer alone;
- the whole access policy of the bucket: each organizer reads, writes and erases under their own prefixes and lists the bucket, and the project's owners keep the bucket and its policy, as a new bucket has it: the role Owner holds no right on a bucket of its own, so without this binding the script would shut out whoever runs it. The script takes back every other binding a new bucket comes with.

Your billing account's ID and the addresses of two people go in the environment, never in a file or your shell's history. The people are the Google accounts of the measurement organizer and of the eval-set organizer; they may be one person. Each variable is required: write `none` for a person who should have no access. A variable left unset stops the script before it changes anything, since a run without it would take that person's access away. The script prints none of the addresses.

```bash
gcloud billing accounts list
read -rsp "Billing account: " TF_VAR_billing_account && export TF_VAR_billing_account
read -rp "Measurement organizer: " BOOTSTRAP_MEASURE_ORGANIZER && export BOOTSTRAP_MEASURE_ORGANIZER
read -rp "Eval-set organizer: " BOOTSTRAP_EVAL_SET_ORGANIZER && export BOOTSTRAP_EVAL_SET_ORGANIZER
just bootstrap
```

It is safe to run again: every step looks before it makes, and it brings back what drifted, the bucket's settings and policy among it. Run it again whenever `bootstrap.sh` or the values it reads change, before you merge, with the same two addresses. It deletes nothing: a bucket, a custom role or a binding it no longer names stays until you delete it yourself.

At the end it prints two lines. Neither is a secret:

```
GCP_WORKLOAD_IDENTITY_PROVIDER=projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/github
GCP_CONFIG_SERVICE_ACCOUNT=infra-config@<project_id>.iam.gserviceaccount.com
```

Write exactly these two lines into `tofu/ci.env`, and nothing else.

## 5. GitHub

In your fork's Settings → Environments, make three environments. Use the names your values give, or the defaults:

| Environment | Deployment branches and tags | Secrets |
|---|---|---|
| `production-config` | Selected branches and tags → `main` | `TF_VAR_billing_account`, `TF_VAR_operator_email` |
| `production` (`deploy_environment`) | Selected branches and tags → `main` | none |
| `production-hosting` (`hosting_environment`) | Selected branches and tags → `main` | none |

`TF_VAR_operator_email` is the address the alerts on Cloud Run's metrics, and the budget's too, are mailed to, and the project's contact for Google's security notifications. Without it no alert on Cloud Run is made, the budget mails only the billing account's administrators and users, and for a project with no organization Google's documentation names nobody to get its security letters ([BREACH.md](BREACH.md#1-what-counts-as-a-breach)). With it, the address gets those letters in place of anyone else: in an organization, its administrators no longer get the project's, so give an address they read too. Set the secrets with `gh secret set <name> --env production-config` so their values stay out of your shell's history. None of the environments asks for reviewers: the review of the pull request is the approval. A copy with [an app for iOS of its own](#15-an-app-for-ios-of-your-own) has a fourth environment, `production-ios`, with the same rule.

The deployment checks these environments itself. After its apply, the job `Configuration` asks GitHub's API that all three exist and run from `main` alone, and stops if not, before the jobs of `api` and `app` run in theirs. GitHub would otherwise create an environment a job names, with no rule of branches. `Configuration` itself runs in `production-config`, so make that one before your first merge.

**Protect your `main`.** A fork does not inherit the platform's ruleset, and the rule "`main` alone" of the environments means only as much as `main` is protected. In Settings → Rules → Rulesets, make one for the default branch:
- no deletion and no force push;
- changes by pull request only;
- required checks, at least `OpenTofu`, `Deploy` and `Documents / docs-check-repo`.

The platform's own ruleset also requires secret scanning, DCO, CodeQL and SonarCloud.

## 6. First apply

Commit `tofu/production.auto.tfvars`, `tofu/backend.hcl` and `tofu/ci.env`. Open a pull request in your fork, and merge it once its checks pass. They include the configuration's own tests (`just tf-check`). They run on synthetic values: `tofu/tests/terraform.tfvars` sets every variable, so nothing you write in `production.auto.tfvars` reaches them.

The merge starts the workflow `Deploy` (`.github/workflows/deploy.yml`), and its job `Configuration` applies the configuration as `infra-config`. On the platform, the first apply made 48 resources with no refusal of rights. Run the workflow again by hand with no part chosen: its apply should say "No changes".

Your fork also carries the platform's list, `deploy/production.json` and the files of `deploy/production/`, and no run of yours has delivered it yet. So the same run builds the image of the `api` release that list names and pushes it into your registry, as in step 1 of [Deploying](#9-deploying), and holds `app` back. It is a release every copy may run, and nothing of it goes beyond your registry until you set `api_image`. Leave the list where it is: a pull request may change the list but not remove it, and [Your list](#8-your-list) puts your own values into it. Not run yet: on the platform, the first apply came before there was a list.

From then on, every merge that changes what the workflow watches applies the configuration again.

**What a merge never does is delete.** The job `Configuration` plans first and applies that very plan. If the plan deletes or replaces anything of your project, the job stops with nothing applied and names each, a secret of a job that it would only let go among them: the checks of a pull request do not see your project, so this is the first place where it shows. If something of the list is not meant to go, mend the configuration with a new pull request. If all of it is, run **Deploy** by hand on `main` with **destroy** chosen. If the service or a job of `api` is among what is replaced, choose **api** in the same run too: it comes back with the image of `api_image`, your first one, and only a deployment of `api` brings it to the release of your list. Then open the run that stopped and choose "Re-run failed jobs": it ships the parts of the list that waited. One replacement needs no word: a resource whose creation failed, as a service whose first revision did not become ready, is made anew by the next run. This guard is held by a test on a small module, and has not stopped a real deployment yet.

## 7. Sign-in with Google

The configuration turns your project to Identity Platform and holds its settings: two authorized domains, no email, phone or anonymous sign-in, no request logging. Turning on Google as a provider is one step in the console. "The IAP OAuth Admin API was shut down on March 19, 2026" ([Programmatically create OAuth clients for IAP](https://docs.cloud.google.com/iap/docs/programmatic-oauth-clients), updated 2026-10-26), and a provider in the module would keep the client's secret in the state.

1. Open the Firebase console of your project → Authentication → Sign-in method → Add new provider → Google → Enable.
2. Set the public name and the support email. Until Google verifies your brand, which needs a domain of your own, users see `<project_id>.firebaseapp.com` on the consent screen rather than the name ([OAuth App Verification](https://support.google.com/cloud/answer/9110914)). If the console asks for a Web client ID and secret, create a client of type "Web application" in Google Cloud → APIs & Services → Credentials. Give it the authorized redirect URI `https://<project_id>.firebaseapp.com/__/auth/handler`, and paste the secret into this form alone. On the platform, the console made the client by itself and asked for nothing.
3. Open Google Auth Platform → Audience: **External** and **In production**. In Testing, sign-in is "limited to up to 100 test users listed in the OAuth consent screen" ([Manage App Audience](https://support.google.com/cloud/answer/15549945)). "If your app utilizes only non-sensitive scopes, it is not mandatory for your app to complete the app verification process" ([OAuth App Verification](https://support.google.com/cloud/answer/9110914)), and the default scopes (email, profile, openid) are not sensitive.
4. Leave the authorized domains alone. The configuration holds them, and its next apply removes any you add by hand.
5. Only for [an app for iOS of your own](#15-an-app-for-ios-of-your-own): open Google Auth Platform → Clients → Create client, choose the type **iOS** and give your app's Bundle ID. Leave App Store ID and Team ID empty and App Check off. The client has no secret. Its ID goes into the block `ios` of [your list](#8-your-list).

Run `Deploy` by hand once more. Its apply should still say "No changes".

## 8. Your list

The platform's first deployment went this way on 2026-11-12, with `api` v0.1.22 and `app` v0.1.0; the releases the platform runs now are those its list, `deploy/production.json`, names. A new release of either goes out the same way: a pull request that changes the list, and its merge. The migrations of a release of `api` come in its binary and run in the job `migrate`, so the steps of the deployment do not change. This section says what the list is made of, and the next how the deployment goes.

The deployment ships what `deploy/` names. A pull request that changes it is checked before the merge, and the merge deploys what changed.

- **`deploy/production.json`** — the list. Its schema is `deploy/schema/production.schema.json`, and [docs/architecture.md](docs/architecture.md#32-the-rollout-list-and-the-deployment) has an example. It names:
  - the exact release of `api` and the sha256 of its binary `api_<tag>_linux_amd64` and of its `Dockerfile`;
  - the exact release of `app` and the name and sha256 of its archive;
  - the sha256 of your `deploy/production/deployment.json`;
  - only for an app for iOS of your own, the block `ios`: its `bundleId`, its `name` and `googleClientId`, the ID from [Sign-in with Google](#7-sign-in-with-google), and later the release to build ([An app for iOS of your own](#15-an-app-for-ios-of-your-own)). Without such an app remove the block: the platform's names its own app;
  - the admission rung, `full` or `author`: the same as `api_admission_rung` in `tofu/production.auto.tfvars`, which tells it to `api`'s service, by default `full`. The check refuses a list whose rung is not the configuration's. `author` admits the models checked on one person's handwriting or on sets drawn by code: for a copy where its author alone learns, or whose privacy policy tells its adults so, as the platform's version 4 does from 2026-11-28 in "How well the models read" — `spec/legal/texts/privacy-policy/4.md` (`api`'s `docs/build.md`; [docs/architecture.md](docs/architecture.md#38-platform-ai-on-novatrail)). A copy at `author` names `api` v0.1.107 or v0.1.108, whose `tutor` admits every model by a run of an eval. The releases from v0.1.60 to v0.1.106 also admit at `author`, with no eval, reading a workbook page and, from v0.1.72, the calls of a task from paper, and those after v0.1.108 the Check and the tutor's words of a task from paper and the words after a correct answer, on Sonnet 5.6 and Opus 5.6, until a step of [CHANGELOG.md](CHANGELOG.md) says otherwise, by the word of the platform's author, which held on the platform's deployment alone: such an `api` takes that word on any copy, whoever learns there, and never stops, since it has no clock. Facts for a learner under 18 — any of `under_13`, `from_13_to_consent` and `from_consent_to_18` in `facts.json` — come with the rung `full`, and the check refuses them at `author`: `tutor` selects its entries by the rung, not by the learner's age, so at `author` those entries would read a child's work.

  Take the files from the releases on GitHub (`gh release download <tag> -R altnovatrail/api`, and the same for `app`), and take each sha256 with `sha256sum`. `api`'s releases also carry a `SHA256SUMS`.
- **`deploy/production/deployment.json`** — the file your copy of `app` reads at its start. Its format is `spec`'s `deployment/`, the version of `spec/deployment/VERSION` (`spec/deployment/README.md`), and it holds:
  - `"format"`, that version;
  - `"api"`, the origin of your `api`: the output `api_origin` of your configuration, `https://<api_service_name>-<project number>.<region>.run.app` — copy the output's value. It is the service's deterministic address, known before the service is, so you write it with your first list. The pull request's check builds the same address from `tofu/ci.env`, `tofu/production.auto.tfvars` and the default in `tofu/variables.tf`, and refuses a file that names another, as the release of `app` does after the merge. Until your list names your own address, the check refuses every pull request that runs it — one that changes `deploy/`, `tools/deploy-check/`, `tools/deploy/`, their packages, `justfile`, the tag of `spec`, `tofu/variables.tf` or the line `api_admission_rung` of `tofu/production.auto.tfvars` — so write the file in the first pull request that does;
  - `"widgets"`, your widgets' domain: the output `widgets_url`, `https://<project_id>-widgets.web.app`. A lesson's widget runs in a frame from this origin, and it must be a registrable domain of its own, apart from your `app`'s and your `api`'s, so that a widget's code reaches neither `app`'s storage nor `api`'s requests. The configuration makes it as a second Hosting site of your project, and `web.app` is a public suffix, so it is one; a self-hoster who serves `app` and `api` at domains of their own still needs this one. The pull request's check builds the same address from your `project_id` and refuses another, as the release of `app` does after the merge;
  - `"signIn"`, the output `app_sign_in` of your configuration.

  The three outputs are in the file `outputs.json` that a run of `Deploy` keeps as an artifact when it delivers something, or come from `tofu -chdir=tofu output -json` after you sign in as in [Without GitHub Actions](#10-without-github-actions).

  `spec`'s schema at the submodule's tag and the schema in the build of `app` must both accept it.
- **`deploy/production/facts.json`** — the deployment facts your copy declares for `api`'s admission to AI, by provider and fact, each to the age categories it holds for. For example, `{"openai": {"data_processing_agreement": ["adult"]}}`. The providers and facts it may name, and its form, are `spec`'s admission table (`spec/admission/admission-table.json` and `$defs/declared_facts` in `spec/admission/schemas/answer-vector.schema.json`). A copy declares only what is true of its own contracts with AI providers. The platform's facts are not yours.
- **`deploy/production/legal/`** — your own legal texts, if your copy has them: the privacy policy, the terms and the consents your `api` gives your learners in place of the platform's. The folder holds `VERSION`, `legal.yaml` and `texts/` alone, in the layout of `spec`'s part `legal/` (`spec/legal/README.md`), with a privacy policy whose section "Who we are" names you, and nothing but files and folders: a link is refused. Check it with `just -f spec/justfile legal-check-dir deploy/production/legal`. The pull request's check `Deploy` runs the same whenever it checks the list. The deployment lays the folder over `api`'s image at `/etc/api/legal` and names that path in `API_LEGAL_DIR`. `api`'s job `check` refuses a folder that breaks the part's rules before the migrations, and so does its service before a revision takes traffic. Without the folder, `api` gives the platform's texts, the texts of its tag of `spec`. `api` gives the texts to anyone, with no token: they hold no learner's data and no secret.
- **The app for iOS**, if your copy has one of its own. It opens its page at `capacitor://localhost`, an origin that is never your site's, so tell `api` to answer it, in `tofu/production.auto.tfvars`: `api_shell_origins = ["capacitor://localhost"]`. The origin is the same in every app built on Capacitor, and it opens nothing by itself: a request needs a sign-in token of your own project. Left out, `api` answers your site alone, and the app cannot reach it. An older `api` than the one that brings the value ignores it.
- **Platform AI**, if your copy opens it. `api` calls a provider only by your own key and only where your facts and your rung admit it. In `tofu/production.auto.tfvars`:
  - `api_catalog_modules`, the IDs of the modules your catalog gives, such as `["novatrail/olympiad-tasks-1", "novatrail/check-board"]`. Left out, the catalog gives every module of the release. `api`'s job `check` refuses an ID the release does not hold, before the migrations;
  - `api_new_profile_modules`, the IDs of the modules a new profile starts with, connected as it is made, such as `["novatrail/olympiad-tasks-1"]`. Left out, a new profile starts with none, and its learner connects what they choose. Name only modules your catalog gives: `api`'s job `check` refuses another, before the migrations. An older `api` than the one that brings it ignores it;
  - `api_reading_mode`, how `api` reads handwriting: `single`, the default, Claude Haiku 5.5 at `medium` alone, as the platform reads, or `pair`, two readers whose readings must agree. `api` reads it from v0.1.58, and its job `check` refuses another value, before the migrations;
  - `api_anthropic_key_version`, the version of the secret `api-anthropic-key` the service mounts. The configuration makes the secret empty. Set a spend limit for the key's workspace at Anthropic first. Then add the key in Cloud Shell, typed and never shown, and name the version it prints, such as `"1"`, in the pull request that sets it:

    ```bash
    read -rsp "key: " KEY; echo; printf '%s' "$KEY" | gcloud secrets versions add api-anthropic-key --project=<project_id> --data-file=- && unset KEY
    ```

    The version must be there before that merge, or the revision its apply makes does not start. A new key is a new version and a new pull request. The key never goes into the repository or into a chat.
- **The databases.** `api` keeps its data in two Postgres databases, its own and OpenFGA's. The platform's are on Neon. You add four connection strings yourself, as the values of secrets the configuration makes, with `gcloud secrets versions add`:
  - the direct ones, for the migrations: `api-migrate-database-url` and `api-migrate-openfga-database-url`;
  - the pooler's, for the service, for `sweep` and, `api-database-url` alone, for `after`: `api-database-url` and `api-openfga-database-url`. The service reads them at its start and does not start without them.

  Add all four before you set `api_image`: the jobs that come with it mount them.

  Each must ask for `sslmode=verify-full`, as `api`'s `docs/build.md` says: on the platform, a string without it stopped the job `api-migrate` with "API_MIGRATE_DATABASE_URL must ask for sslmode=verify-full". Neon's Connect window gives `sslmode=require`; change it. In Cloud Shell, or wherever `gcloud` is signed in as an owner of your project, this asks for each string without echoing it, mends its `sslmode`, and adds it, or asks again for a string it cannot take. The first two are the direct strings; on Neon, the pooler's host has `-pooler` in its name and the direct one has not.

  ```bash
  for s in api-migrate-database-url api-migrate-openfga-database-url api-database-url api-openfga-database-url; do
    while :; do
      read -rsp "$s: " v; echo
      v="${v/sslmode=require/sslmode=verify-full}"
      [[ "$v" == *sslmode=verify-full* ]] && break
      echo "$s: no sslmode=verify-full, give it again"
    done
    printf '%s' "$v" | gcloud secrets versions add "$s" --project=<project_id> --data-file=-
  done
  unset v
  ```

  A string goes from Neon to the secret and nowhere else: not into a file of the repository, not into a chat.

Run `just deploy-check` before you open the pull request. It downloads the releases from GitHub and checks their signatures with Sigstore, so it needs the network and a fetched `origin/main`. The pull request's check `Deploy` runs it again.

## 9. Deploying

After a merge, the workflow delivers only the parts of the list that changed: `api`'s image or release, the facts, `app`'s build. Whenever `api` or `app` changes, it first releases the widgets' bundles on your widgets' site: the bundles of the packages of the release of `modules` that your list's `api` pins, each checked by its digests from the signed index, so that no lesson of a new `api` or a new build waits on its bundle. Your legal texts go with the facts, and so do the rung, `api_reading_mode`, `api_catalog_modules`, `api_new_profile_modules` and `api_anthropic_key_version`: a change of `deploy/production/legal/` alone runs the check of the configuration and a new revision on the release that takes the traffic, with the texts laid over its image anew, and builds no release and runs no migration. `api` goes in steps, because its jobs and its service are made with their first image, and `app` goes after `api`'s service, which its `/deployment.json` names:

1. With no `api_image` in your values, there are no jobs and no service. When a run's list names a release of `api` that the last run that delivered did not, the run builds `api`'s image alone from that release, pushes it into your registry, holds `app` back, and prints `IMAGE=<region>-docker.pkg.dev/<project_id>/images/api@sha256:…` in its job `api`. If your list keeps the release of the platform's list, your first merge built it already ([First apply](#6-first-apply)). To ask for that alone, or to print the reference of an image your registry holds already, run `Deploy` by hand with **image** chosen.
2. Put that whole reference, not only the `sha256:…`, into `tofu/production.auto.tfvars` as `api_image`, and merge. The jobs are made, `api-tasks` among them, which only you run ([A task that is wrong](#14-a-task-that-is-wrong)). Before this merge, add the values of the four connection strings ([Your list](#8-your-list)), and a first version of the facts, `gcloud secrets versions add api-admission-facts --project=<project_id> --data-file=deploy/production/facts.json`: the jobs mount them, the job of the check the facts. The deployment adds the version it checks and deploys anyway.
3. Run `Deploy` by hand with **api** chosen. It adds a version of the facts, runs the check of the configuration on exactly that version, then the migrations. A job that fails stops the run there; its own log is in Cloud Run → Jobs → the job → its execution → Logs, and the run's log says only which job it was.
4. Set `api_serving = true`, and merge. The values of the four connection strings must be there by now ([Your list](#8-your-list)): the service reads the pooler's at its start, and without them its first revision does not become ready. The service is made, and with it the schedule of `sweep`, every day at 09:00 UTC: before it, the databases are not migrated yet. Run **api** again to roll it out: a revision, all traffic to it, then the job `after`. If `after` fails, the new revision serves already, and that run ships no `app`. If you named an operator, they get a mail when a run of `sweep` fails, and when `sweep` has completed no run in 25 hours: Cloud Scheduler did not call it, or the schedule is paused. That second mail may come once before the first run at 09:00 UTC, while the job has no run yet. A job by the clock runs every day and takes 3000s at most: the configuration refuses another schedule or timeout in `api_jobs`, because the second alert looks 25 hours back.
5. The run of the merge that sets `api_serving = true` ships `app` too: the build with your `/deployment.json` to `https://<project_id>.web.app`. Until then a run holds `app` back and says so, and a release of `app` started by hand refuses while the configuration has no service; it refuses too a `/deployment.json` whose `api` is not `api_origin` or whose `widgets` is not `widgets_url`.
6. Let your learners in. `api` takes nobody from a country you have not allowed, and an account is made only by an invite code. Both are commands of `api`'s binary that you run yourself, not jobs of the deployment: "a job's output is kept in its log, the code with it" (`api`'s `docs/build.md`, «Commands»). In Cloud Shell, with the binary of your list's release checked against its sha256 in `deploy/production.json` and the pooler's string read from its secret:

   ```bash
   (
     set -euo pipefail
     cd ~ && rm -f api
     curl -fsSLo api https://github.com/altnovatrail/api/releases/download/<tag>/api_<tag>_linux_amd64
     echo "<sha256 of the binary>  api" | sha256sum --check
     chmod +x api
     export API_DATABASE_URL="$(gcloud secrets versions access latest --secret=api-database-url --project=<project_id>)"
     ./api countries allow US     # once for each country, here the platform's own
     ./api countries list
     ./api invite                 # once for each learner: its last line is the code
   )
   rm -f ~/api
   ```

   The block runs in a subshell that stops at the first failure: a binary that fails its sha256 never runs, and the string leaves with the subshell.

   Each code makes one account, and you hand it to the learner yourself. A learner who signs in with Google and gives the code has an account.

   **The debug mode of the models** is a right of an account, and an account made by a code has it off. With it the account chooses which model serves the calls of a task from paper, past the admission list, and sees what every call of a model made for it returned and cost, in each of its profiles. So give it to yourself or to a person who debugs the models with you, and never to an account that holds a child's profile. The person signs in and gives their code first. Then find them in the Firebase console, Authentication → Users, and copy their User UID. This block asks for it, so that it stays out of the shell's history:

   ```bash
   (
     set -euo pipefail
     cd ~ && rm -f api
     trap 'rm -f ~/api' EXIT
     curl -fsSLo api https://github.com/altnovatrail/api/releases/download/<tag>/api_<tag>_linux_amd64
     echo "<sha256 of the binary>  api" | sha256sum --check
     chmod +x api
     export API_DATABASE_URL="$(gcloud secrets versions access latest --secret=api-database-url --project=<project_id>)"
     read -rp "User UID: " uid
     ./api debug-access grant "$uid"     # or revoke, to take the right back
   )
   ```

   It prints `granted` or `revoked`, and the account has the right, or not, from its next request. "no account has this UID, or it is being deleted" means that the person has not given their code yet, or that the UID is another project's. Do not run the command as an execution of a job: the call that starts the job would carry the UID into Cloud Run, while `api` itself writes it neither in its output nor in its log.

## 10. Without GitHub Actions

You can run every step by hand with the same recipes, but as **your own account rather than `infra-config`**. You still need the GitHub repository of your fork. `bootstrap.sh` and the configuration build the pool and its provider for its subject, and they cannot be left out. A copy not on GitHub at all would have to change both, and that is not supported. The limits put on the configuration's identity, `infra-config`, then do not hold. Whatever your account may do, the apply may do. Prefer the fork with Actions.

```bash
gcloud auth application-default login
read -rsp "Billing account: " TF_VAR_billing_account && export TF_VAR_billing_account
read -rp "Operator's email: " TF_VAR_operator_email && export TF_VAR_operator_email

tofu -chdir=tofu init -backend-config=backend.hcl -lockfile=readonly
tofu -chdir=tofu plan                       # read what it will change
just ci-tf-apply                            # plan again and apply it; `just ci-tf-apply true` lets the plan delete
just ci-tf-outputs /tmp/outputs.json        # the outputs the deployment reads

just deploy-check                           # the list, as a pull request would check it
just deploy-api-image /tmp/outputs.json     # api's image, before api_image is set
just deploy-api /tmp/outputs.json           # api's release: check, migrations, revision
just deploy-api-facts /tmp/outputs.json     # the facts and your legal texts alone, checked before the revision
just deploy-app /tmp/outputs.json           # app's build on Hosting
just deploy-app-check /tmp/outputs.json     # what the site answers
just deploy-widgets /tmp/outputs.json       # the widgets' bundles on the widgets' site, before api and app
just deploy-widgets-check /tmp/outputs.json # what the widgets' site answers
```

An app for iOS of your own takes a Mac too: its [section](#15-an-app-for-ios-of-your-own) has the commands.

The provider bills your project for the calls, through `billing_project` in `tofu/versions.tf`, so your own login works for the apply. Two things are not checked:

- **`app`'s and the widgets' releases with your own login.** `just deploy-app` and `just deploy-widgets` send your access token to Hosting's API without naming a project to bill. Google's APIs may refuse a person's token like that. Nobody has run it so.
- **Docker.** Building `api`'s image needs Docker with buildx, and the devcontainer has neither. Run those recipes where Docker is.

The workflow's checks of `main` and of the environments do not apply either, so deploy only from your `main`.

## 11. Logs, region and what only the platform has

- **Logs** are kept as on the platform. Cloud Run's request logs, which hold the client's IP address, are excluded before storage. Your logs are kept 30 days in your region, and Google's audit logs 400 days. The reads of your secrets' versions are audited and kept with your logs, with the reader's email and IP address — your service accounts', your CI's and yours —, so that a breach shows who read a connection string; they add to your log volume, which is free up to 50 GiB a project a month (sources 7.1).
- **What platform AI called and cost.** `api` writes a line `ai_usage` into its log for each model it asked, with the tokens and the cost by `tutor`'s prices, and nothing of who asked. In Cloud Shell, this block reads the last seven days and prints two tables:

  ```bash
  gcloud logging read 'resource.type="cloud_run_revision" AND jsonPayload.message="ai_usage"' --project=<project_id> --bucket=default-<region> --location=<region> --view=_AllLogs --freshness=7d --limit=100000 --format=json > ~/ai-usage.json

  # Each call: when, the method, how it ended, the models asked, USD.
  jq -r 'def sec: .[:19] + "Z" | fromdateiso8601;
    [.[] | .jsonPayload + {at: .timestamp}] | sort_by(.at)
    | reduce .[] as $l ([];
        if length > 0 and .[-1].method == $l.method and .[-1].ms == $l.duration_ms and ($l.at | sec) - (.[-1].at | sec) <= 1
        then .[-1].models += [$l.model] | .[-1].usd += ($l.cost_micro_usd // 0)
        else . + [{at: $l.at, method: $l.method, ms: $l.duration_ms, outcome: $l.ai_outcome, models: [$l.model // "no answer"], usd: ($l.cost_micro_usd // 0)}] end)
    | .[] | [.at[:19], (.method | split("/") | last), .outcome, (.models | join(" + ")), .usd / 1e6] | @tsv' ~/ai-usage.json

  # Each day of UTC, method and model: calls, those priced at their worst, tokens of input, written to the cache, read from it and of output, USD.
  jq -r '[.[] | .jsonPayload + {day: .timestamp[:10]} | select(.model)] | group_by([.day, .method, .model])[]
    | [.[0].day, (.[0].method | split("/") | last), .[0].model, length, (map(select(.billed | not)) | length),
       (map(.input_tokens) | add), (map(.cache_write_tokens) | add), (map(.cache_read_tokens) | add), (map(.output_tokens) | add),
       (map(.cost_micro_usd) | add) / 1e6] | @tsv' ~/ai-usage.json

  rm ~/ai-usage.json
  ```

  - **One reader or two.** With `api_reading_mode` `single`, a `SubmitWork` that checks a handwritten task of a module names one model, Haiku. Two models joined by `+` are the mode `pair`. A task from paper is a `SubmitWork` too, and may name up to three, asked in turn.
  - **Against the provider's bill.** Compare the second table's sums with the cost the provider's console shows for the key's workspace on the same days. A call on a learner's own key is in the log and not on your bill. A call that no model answered has no cost in the log and may have one on the bill.
  - **What the quota counted** is in the database `api`, of your key's calls alone, and only for the last days: the daily job deletes a day's counters a day after it ends. In the SQL Editor of your Neon project, on the database `api`:

    ```sql
    SELECT day_start, day_end, count(*) AS accounts,
           round(sum(spent_micro_usd) / 1e6, 6) AS spent_usd,
           round(sum(reserved_micro_usd) / 1e6, 6) AS reserved_usd
    FROM account_quota
    GROUP BY day_start, day_end
    ORDER BY day_start;

    SELECT closed_at FROM platform_ai;
    ```

    A day here is the family's, by its device's clock. The sum may stand above the log's: a call whose cost is not known is counted by its reserve. `reserved_usd` is not zero only while a call is going, or after one that was cut off. The second query gives a time only while platform AI is closed by the provider's limit on your key.
- **Traces.** Cloud Run traces some requests by itself. Cloud Trace's API stays on, because Cloud Scheduler depends on it, so traces may come. They are kept in your region.
- **Region.** Everything regional is in yours. What the platform decided about its learners' region is the platform's.
- **Only the platform's:**
  - the project `novatrail` and its address;
  - the keys for eval and their pool, `github-eval`;
  - the platform's deployment facts.

  None of them reaches a copy.
- **A breach of your learners' data.** [BREACH.md](BREACH.md) is the procedure for one. Its part 1 fits your copy as it is: read your project, region and Neon project for the platform's. Its part 2 is what the platform's operator, a company in Texas, does by the breach laws of the US states and by the GDPR. Write your own part 2 from the laws that bind you, and keep the records of your cases outside your fork.
- **A request about somebody's data.** [DATA-REQUESTS.md](DATA-REQUESTS.md) is the platform's procedure for a person who asks to see, correct, copy or delete their data. Its steps in the app, the database and the bucket fit your copy; the deadlines and the letters are those of the platform's privacy policy, so bring them in line with yours. Its log is kept a year in your operator's bucket, under `requests/`, by a rule `tofu/bootstrap.sh` puts there.

## 12. Running the whole platform on one machine

> **Status, 2026-11-12.** Checked against the author's first run of `app` with `api` from source, on 2026-11-12, and against the code of `app` at `main` 55ab358 and of `api` v0.1.27. That run went the whole way in a browser: sign-in through Google, lessons, handwriting read by two models, hints and the engine's choices. The steps are in the two READMEs; this section points to them and says how the pieces fit.

A local run is the platform from source: `api` and `app`, each in its own devcontainer and run by its own recipes, with the browser on your machine. It is how the author's first app runs. It needs no copy on Google Cloud, no list and nothing from this repository: `infra` deploys releases, and a local run has none. What `infra` gives here is this section.

It is not offline. Sign-in goes to a Firebase project and `api`'s databases are on Neon. `api` puts it so: "the first app runs locally: `app` and `api` on one machine, preflight is local, and the token check, the database and the AI provider go over the network, as in a deployment" (`api`'s `docs/architecture.md`, «Протокол между `app` и `api`», in Russian). A reading of handwriting goes to Anthropic with the key whose file `dev.env` names, outside the repository. Whoever runs `api` brings that key, and each reading is a paid call on its account.

### `api`

Follow "Run on the dev projects" in [`api`'s `docs/build.md`](https://github.com/altnovatrail/api/blob/main/docs/build.md#run-on-the-dev-projects), in `api`'s devcontainer, which holds from `api` v0.1.63 what its README held: it names every line of the configuration, and its section "With app" the steps of a run with `app`. They come to this:

1. The configuration is the file `/home/vscode/.novatrail-dev/dev.env`, in a Docker volume of the container, outside the repository. It holds the databases' strings, the Firebase project and the service account's key, the folder of the modules' packages, admission to AI and the key of Anthropic, and the project's Web API key, which `just dev-check` alone reads.
2. `just packages` lays the packages of the release of `modules` that `api` pins, v0.2.5 of format 0.4, into the folder `API_PACKAGES_DIR` names, and only into an empty one. The catalog then holds olympiad mathematics, the first app's module, and two small modules.
3. `just dev migrate`, then `just dev countries allow US` and `just dev invite`. The country lets the owner's profile be created. The invite code, printed once, lets one owner create an account, and a deleted account needs a new one.
4. `just dev serve` listens on port 8080 of every interface of its container. On the Docker network `novatrail-api` the container is `api`, by the alias of its devcontainer, so `app`'s proxy reaches it at `http://api:8080`; a container made before the alias came gets it by "Rebuild Container" (`api`'s README, `main` 0a65ddb).

`API_APP_ORIGIN` is `http://127.0.0.1:5173`, as `api`'s `docs/build.md` and `app`'s `docs/architecture.md` both have it, and as the author's run set it. Left unset, it works too. Behind `app`'s proxy every request comes from `app`'s own origin: unset, `api` answers no CORS, and set, it adds CORS's headers for that one origin and refuses no request (`internal/server/cors.go` of `api`). `API_SHELL_ORIGINS`, the native shells' origins, is for the app for iOS alone, and a run in the browser needs none.

`just dev-check` runs the whole way once by itself, with a test user, and is a quick check that the configuration holds.

### `app`

Follow "Run locally with api" in [`app`'s `docs/README.md`](https://github.com/altnovatrail/app/blob/main/docs/README.md#run-locally-with-api), in `app`'s devcontainer:

1. Copy `deployment.example.json` to `deployment.local.json`, which git ignores, and fill in `signIn` from the dev project's Web App. The development server and `vite preview` serve it as `/deployment.json`. Its format is `spec`'s, the version of `spec/deployment/VERSION` (`spec/deployment/README.md`):

   ```json
   {
     "format": 2,
     "api": "http://127.0.0.1:5173",
     "widgets": "http://127.0.0.1:5174",
     "signIn": {
       "service": "firebase",
       "apiKey": "<the Web App's API key>",
       "authDomain": "<project_id>.firebaseapp.com",
       "projectId": "<project_id>",
       "appId": "<the Web App's ID>"
     }
   }
   ```

2. `just dev`, whose proxy finds `api`'s container by its name, `http://api:8080`; `NOVATRAIL_API` names another address (`app`'s `docs/README.md`, `main` d93b7d7). Then open `http://127.0.0.1:5173`.

What holds the file to that shape:

- `api` is the origin of `app` itself. Both servers of `app`, the development server and `vite preview`, listen on `127.0.0.1:5173` with `strictPort`, so a second one on a taken port stops rather than moving to another, and lead `api`'s paths to `NOVATRAIL_API` by a proxy; with no `NOVATRAIL_API`, there is no proxy. `app` serves the file only when its `api` is the origin of the server that serves it. The lower layer of the page's CSP lets no origin over `http` but its own, so a browser would refuse `api` on a port of its own, though the format accepts it (`app`'s `docs/architecture.md`, «Локальный запуск», in Russian).
- `api` may be `http` only because `app` itself is open on a loopback host: the rule `deployment.loopback`. So may `widgets`, by `deployment.widgets-loopback`: `app`'s development server starts the widgets' server beside it on `127.0.0.1:5174`, another origin than the page's, and forward that port too (`app`'s `deployment.example.json`). A loopback host is `127.0.0.1`, `localhost` or `[::1]`, and nothing else.
- `projectId` is the project in `API_FIREBASE_PROJECT_ID`: `api` accepts ID tokens of that one project.
- Open `app` at `http://127.0.0.1:5173`, not at `localhost`. The Firebase project of a local run has `127.0.0.1` among its authorized domains, and Firebase matches an IP address only exactly (`app`'s `docs/architecture.md`, in Russian).

### The two containers

Each devcontainer comes up on a Docker network of its own, `novatrail-api` and `novatrail-app`, and `app`'s container joins `api`'s network too, by the `runArgs` of its `devcontainer.json`. `api`'s container publishes no port. The browser talks to `app`'s origin alone, and the request to `api` goes on from `app`'s proxy, inside `app`'s container, to `api`'s container on `novatrail-api`, by its name there, `api`. Each devcontainer names its container by its repository, `--network-alias=<repository>` in its `runArgs` right after its own network, since Docker gives an alias on the first network alone; the name stays while the address a rebuild gives the container may change. One container of a repository runs at a time, since a second would take the same name. Before it starts, each devcontainer makes the folder `.epics` beside your clones, if it is not there, and mounts it at `/workspaces/.epics`: the clones of a task across repositories go there, and a local run leaves it empty.

Your browser reaches `app` through a port that VS Code forwards to your machine ([Developing inside a Container](https://code.visualstudio.com/docs/devcontainers/containers#_forwarding-or-publishing-a-port), updated 2026-11-04, read 2026-11-10):

- Open each repository in its own VS Code window. VS Code forwards 5173 by itself when `just dev` runs in the terminal of `app`'s window. Otherwise, run **Forward a Port** in `app`'s window, or use its Ports view. Neither `devcontainer.json` names a port to forward.
- The port on your machine must be 5173 too: `http://127.0.0.1:5173` is the origin in `deployment.local.json` and the one Firebase lets sign in. "A notification will tell you the localhost port you should use to access the port in the container", and it may be another: "it was mapped to port 4123 on localhost". Then free 5173 on your machine and forward the port again.
- `app`'s server listens on `127.0.0.1` in its container and still answers: "Forwarded ports, on the other hand, actually look like localhost to the application".

### A Firebase project

A local run needs one. The format requires `signIn` with the service `firebase`, has no default and no field for an emulator, and `authDomain` is a host name with no port. `api` refuses to start with `FIREBASE_AUTH_EMULATOR_HOST` set, because the emulator verifies no signature.

It is `api`'s dev project, on the free Spark plan with sign-in through Google: one project for `api` and `app`. For `app`, the author adds to it once, in the Firebase console:

- a Web App, in Project settings → Your apps, whose app ID goes in `signIn`. Its API key is the project's Web API key, which `api`'s `dev.env` already holds as `API_DEV_WEB_API_KEY`. The author's first sign-in failed on a wrong `apiKey` in `deployment.local.json`, before any request reached `api`;
- `127.0.0.1` in Authentication → Settings → Authorized domains.

Your copy's project is not for this. The module keeps its authorized domains to `<project_id>.firebaseapp.com` and `<project_id>.web.app`, with no loopback host.

### What `infra` does not give, and why

- **A Firebase project for a local run.**
  - The module turns on Identity Platform through OpenTofu, which needs a project with billing, on the Blaze plan. Its budget needs a billing account too. A local run needs neither.
  - The module keeps loopback hosts out of a deployment's domains.
- **A compose file or emulators.**
  - Work runs inside the devcontainers, and neither has Docker: a compose file would run on your machine, beside them.
  - `api` keeps its databases on Neon, not in a container.
  - The Hosting emulator was rejected for `app`'s build, and `api` refuses the sign-in emulator.
- **A list, a `/deployment.json` or facts in `deploy/`.** They name releases and a deployment, and a local run has neither.

## 13. Upload links to the operator's bucket

An adult who writes samples on the samples page, or a parent who signs a form, sends the files to the operator's bucket by an upload link the organizer gives. The link is one HTML page, made by `tools/organizer/organizer.mjs`. Its forms post the files straight to Cloud Storage, each under a random name, so neither your server nor GitHub sees them. A page works for at most 12 hours from when it was made: Google signs it for the upload service account with no key, and such a signature lasts no longer.

Run the tool as the organizer, not as the operator. Use a clone of your fork, since the tool reads your project and the operator's bucket from `tofu/production.auto.tfvars`, or from the file `--tfvars=FILE` names. Run it on Linux or macOS, or in Cloud Shell, where `gcloud` and Node.js are, signed in as your own Google account: the address `bootstrap.sh` was given for you. The devcontainer has no `gcloud`. The tool needs no package of `tools/`. It runs `gcloud` by an absolute path, never by `PATH`: from where the Google Cloud CLI usually installs it, or from `ORGANIZER_GCLOUD` — `export ORGANIZER_GCLOUD="$(command -v gcloud)"` when the tool says it found none.

**Make a link** at the session, for the purpose `measure` (an adult's measurement), `child` (children's samples) or `eval-set` (an eval set's volunteer):

```bash
gcloud auth login
node tools/organizer/organizer.mjs link measure --samples=10
```

It prints the session's ID, the time the page stops working, and the file it wrote, `upload-<purpose>-<session>.html`, which `.gitignore` keeps out of a commit. Give that file to the adult alone: anyone who holds it can send files under the session's folder until it expires. The page has a form per sample file, `.json` up to 16 MiB, and three forms for the scan of the form, as a PDF, a JPEG or a PNG up to 10 MiB. A form sends one file, once. Each answer opens in a new tab: an XML answer that names a `Key` means the file arrived. A second sending of the same form is refused, since the upload service account cannot overwrite a file.

- `--samples=N` — how many sample forms, 1 to 100; 10 if not given.
- `--hours=H` — how long the page works, 1 to 12 hours; 12 if not given.
- `--session=<ID>` — a new page for a session that has one already: more forms, or a page that expired. The files land in the same folders.
- `--out=FILE` — another name for the page. The tool never writes over a page already there.

**Set each Custom-Time.** The bucket's rules erase forms, records and reports by their Custom-Time, and leave a file without one forever. Set it once you accept a form, and on every record and report you write. Use the session's date in UTC; the tool works out the rest by where the object lies:

| The object | `--date` | Custom-Time the tool sets |
|---|---|---|
| a measurement form or a parent's form, `measure/forms/` or `child/forms/` | the last session under the form | that date plus 730 days, so the form stays 5 years after its samples |
| your record of a session, `measure/records/` or `child/records/` | the session | that date |
| a runner's report, `measure/reports/` or `child/reports/` | the session of the earliest sample it names | that date |
| a volunteer's form or its record, `eval-set/forms/` | the signature | that date |

```bash
node tools/organizer/organizer.mjs time measure/forms/<session>/<name>.pdf --date=2026-11-13
gcloud storage cp record.json gs://<operator bucket>/measure/records/<name>.json
node tools/organizer/organizer.mjs time measure/records/<name>.json --date=2026-11-13
```

A new session under the same form moves its date forward with the same command. The tool refuses a date that would have the rule erase the object at once, which a year mistyped would do: the bucket keeps no erased file. It refuses a date later than tomorrow by UTC too, for `--date` and `--erased` alike: a session or an erasure that has not happened has no date yet. A Custom-Time never moves back:

- **A withdrawal.** You erase the samples of a code before their term. Then rewrite the form with the day you erased them, which starts its 5 years from that day. The form keeps that day, and `time` no longer moves it: a new session takes a new form.

  ```bash
  node tools/organizer/organizer.mjs withdraw child/forms/<session>/<name>.jpg --erased=2026-11-20
  ```

- **A contributed sample.** A sample of an eval set enters a module. Then move the volunteer's form and its record out of reach of the 12-month rule:

  ```bash
  node tools/organizer/organizer.mjs contribute <session>
  ```

  Erase the file's copy under `eval-set/samples/` once it is entered, and a file that fails your check at once. A file you never enter the bucket's rule erases 12 months after its upload, so never rewrite or move one: that makes the file anew and starts its 12 months again.

**Check.** `untimed` lists the forms, records and reports of `measure/` and `child/` that have no Custom-Time, which no rule would ever erase:

```bash
node tools/organizer/organizer.mjs untimed
```

## 14. A task that is wrong

An adult can report a task of a module from the task itself: a wrong key, unclear words, something not fit for the age. You review each report within 3 days, and you can stop a task for every learner in a few minutes, with no release.

**You get a mail for a report**, if you named an operator. It names the module, its version, the task and the reason the adult chose from a list. It holds neither the adult's words nor who wrote them. The same report again within five minutes brings no second mail, and there are 20 such mails a day at most, so look at the list, not only at the mails.

**Get ready.** In Cloud Shell, as the project's owner. The job `api-tasks` runs `api`'s command `tasks`, and the second function prints what its last execution wrote, under that execution's name:

```bash
P=<project_id> R=<region>     # the platform's: novatrail and us-east4
tasks() { gcloud run jobs execute api-tasks --project="$P" --region="$R" --wait "$@"; }
printed() {
  local e
  e="$(gcloud run jobs describe api-tasks --project="$P" --region="$R" --format='value(status.latestCreatedExecution.name)')"
  echo "== $e"
  gcloud logging read "resource.type=\"cloud_run_job\" AND labels.\"run.googleapis.com/execution_name\"=\"$e\" AND textPayload:*" --project="$P" --bucket="default-$R" --location="$R" --view=_AllLogs --order=asc --format='value(textPayload)'
}
```

**1. See what is reported.** The list names each task that was reported: the module, the version, the reason, how many reports there are and how many of them wait, and the day to review them by. Then it names the tasks stopped already, and whether the index of the modules holds each stop. Last, it names the tasks that the index withdraws and you did not stop: they are given to nobody either. It names no person and quotes nobody.

```bash
tasks; printed
```

The log may come some seconds late. If `printed` shows a name and nothing under it, run `printed` again.

**2. Read the adults' words.** They may tell of a person, so they never go through a job, whose output stays in the log. Use the binary of your list's release in your own terminal, as for the invite codes in [Deploying](#9-deploying):

```bash
(
  set -euo pipefail
  cd ~ && rm -f api
  trap 'rm -f ~/api' EXIT
  curl -fsSLo api https://github.com/altnovatrail/api/releases/download/<tag>/api_<tag>_linux_amd64
  echo "<sha256 of the binary>  api" | sha256sum --check
  chmod +x api
  export API_DATABASE_URL="$(gcloud secrets versions access latest --secret=api-database-url --project=<project_id>)"
  ./api reports list
  # ./api reports review <id>     # once you have dealt with it, for each report: the list has its ID
)
```

The list also says what cannot wait three days, such as a child in danger. Solve the task yourself before you decide.

**3. Try the stop.** Without `-confirm` nothing changes: the command only counts what the stop would touch. Put no space after a comma.

```bash
tasks --args=tasks,stop,-module=novatrail/olympiad-tasks-3,-task=<task>,-reason=wrong_key; printed
```

| `-reason` | When | What the learners have done on it already |
|---|---|---|
| `wrong_key` | the task judges answers wrongly, whatever else is wrong with it | counts no more, neither for nor against them |
| `answer_leak` | the answer can be seen before solving | stays as it is |
| `unsuitable_content` | the content does not fit the learners | stays as it is |

The task is stopped in every version of the module, later ones too. `-version` only says in which versions it was wrong, so that the work on a version with the right key still counts. Leave it out to name every version that holds the task, or give it once for each: `-version=3.1.0,-version=3.2.0`.

A line `api: nothing is changed: …` says that the module, the task or the version is not known: mend the line, for the same one run again will not help.

**4. Stop it.** The same line with `-confirm` at the end:

```bash
tasks --args=tasks,stop,-module=novatrail/olympiad-tasks-3,-task=<task>,-reason=wrong_key,-confirm; printed
```

If this execution fails, look at its log in Cloud Run → Jobs → `api-tasks`, and run the same line again: once the stop is written it holds, and a second run finishes what is left.

> **A stop cannot be taken back, and no command puts another task in its place.** If you stopped a right task by mistake, or once a wrong one is mended, the module's next version brings the task under a new ID.

**What happens then:**

- From the next request nobody is given the task, and it leaves the examples. A lesson that holds it skips it and goes on.
- Work that is open on it closes with no verdict. The learner sees a calm card: the task was taken away and does not count.
- The adult sees in "Tasks and mistakes" that the task does not count. Nobody gets a notice.
- With `wrong_key`, what the learner model thinks of each learner is worked out again without the answers to it.

**5. Make it last.** The stop lives in your database. The lasting record is a line of `withdrawn-tasks.yaml` in the repository `modules`, which `just withdraw-task <module> <task> <reason> [<version>…]` writes there, with the module by its folder, such as `olympiad-tasks-3`, and with the same reason and versions. It goes out in the next release of `modules`, and reaches every copy with the release of `api` that takes it. Until then `tasks` lists the stop as one the index does not hold yet. Do it soon, but the stop does not wait for it. If you run a copy, the modules are the platform's: open an issue in [`modules`](https://github.com/altnovatrail/modules/issues), with the task and what is wrong, and nothing about a learner.

**How long the reports are kept.** A report of a task stays until you review it and for a year after, also when the task is stopped or has left its module: the report itself names the module, the version and the task. When the profile or the account is deleted, the report stays for that time without their IDs. The record of a stop is never deleted, and it holds nothing about a learner.

## 15. An app for iOS of your own

Skip this section unless you want one: your site works in a browser on an iPhone and an iPad without it. The platform's app opens the platform alone, so a copy builds its own, under its own name and with its own Apple account. The deployment builds it from `app`'s release and your `deployment.json`, signs it and sends it to TestFlight, on GitHub's machines with macOS. Nobody has run it to the end yet: neither the platform nor a copy has sent a build to Apple this way.

**What you need from Apple**, all of it by hand, once:

1. A membership of the [Apple Developer Program](https://developer.apple.com/programs/), which is paid by the year.
2. A Bundle ID of your own, in [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list), with no capability chosen. It cannot be changed after the first build.
3. The app with that Bundle ID in [App Store Connect](https://appstoreconnect.apple.com/), and in its TestFlight an **internal** group with you in it. Choose **Enable automatic distribution** for the group. Turn its tester feedback off: a screenshot sent from the app may show a child's work.
4. A certificate for distribution. Make its key and the request on your own machine, in a folder outside the repository:

   ```bash
   umask 077
   openssl req -new -newkey rsa:2048 -nodes -keyout distribution.key -out distribution.csr -subj "/CN=distribution"
   ```

   Then Certificates → **+** → **Apple Distribution**, give it `distribution.csr` and download the `.cer` file.
5. A profile: Profiles → **+** → Distribution → **App Store Connect**, your Bundle ID, the certificate of step 4. Download the `.mobileprovision` file.
6. A key of the App Store Connect API: Users and Access → Integrations → App Store Connect API → **Team Keys**, of the role **Developer**. The `.p8` file is downloaded once. The page shows the key's ID and the issuer's.

**In GitHub**, make the environment `production-ios` with the rule `main`, as the others in [GitHub](#5-github), and give it six secrets. The three files go in as they came from Apple, and the two IDs are typed:

```bash
R=<your GitHub name>/infra
base64 < distribution.cer | gh secret set IOS_CERTIFICATE --env production-ios -R "$R"
gh secret set IOS_CERTIFICATE_KEY --env production-ios -R "$R" < distribution.key
base64 < <name>.mobileprovision | gh secret set IOS_PROFILE --env production-ios -R "$R"
gh secret set APP_STORE_CONNECT_KEY --env production-ios -R "$R" < AuthKey_<key ID>.p8
gh secret set APP_STORE_CONNECT_KEY_ID --env production-ios -R "$R"
gh secret set APP_STORE_CONNECT_ISSUER_ID --env production-ios -R "$R"
```

Then delete the files, or keep them where only you can read them. With the certificate's key and the key of the API together anyone can send your testers an app under your name ([BREACH.md](BREACH.md#3-cut-the-access)).

**In your values:** Google's client of the type iOS ([Sign-in with Google](#7-sign-in-with-google), step 5), and `api_shell_origins` ([Your list](#8-your-list)).

**In your list**, the block `ios`. The first three values are yours, and the rest names one release of `app` that carries `app-ios_<tag>.tar.gz`. Take each sha256 with `sha256sum`, as for the site, or let `just pin-ios <tag> <folder>` write the three from a folder with the release's `SHA256SUMS` and both archives. Do it once the secrets are there:

```json
"ios": {
  "bundleId": "org.example.trail",
  "name": "Example Trail",
  "googleClientId": "<number>-<letters>.apps.googleusercontent.com",
  "release": "v0.3.0",
  "archive": { "name": "app-ios_v0.3.0.tar.gz", "sha256": "<sha256>" },
  "site": { "name": "app_v0.3.0.tar.gz", "sha256": "<sha256>" }
}
```

The pull request builds the app on a Mac without your secrets, in the workflow **iOS**. After the merge the deployment ships `api` and the site first. Then its job `iOS / TestFlight` builds, signs and sends the app, waits until Apple has processed it, and the build appears in TestFlight. The number of the build is the number of the run. To send a new build of the same release, run `Deploy` by hand with **ios** chosen.

- **A build opens for 90 days.** Send a new one before that, by a new release or by hand.
- **The certificate and the profile end**, usually after a year. The job reads the days and warns from 90 days before. Then repeat steps 4 and 5 and set the three secrets anew.
- **No Mac came.** GitHub cancels a job that waited fifteen minutes for a machine. Choose "Re-run failed jobs". While the job waits, or Apple processes the build, the next deployment waits too: cancel the run if that one is urgent, and the merge after it sends the app again.
- **Apple refused the build.** The job says why in Apple's words. Mend it, and run `Deploy` with **ios** again.
- **Without the environment or a secret** the job fails and names what is missing. `api` and the site are deployed by then.

**On a Mac of your own**, with the Xcode that `.github/workflows/deploy.yml` names and the secrets in the environment's variables of the same names, after `just deploy-ios-files files` where the devcontainer is:

```bash
node tools/deploy/ios-mac.mjs ready files                  # the certificate and the profile
node tools/deploy/testflight.mjs check files/build.json    # the key, the app, the group
node tools/deploy/ios-mac.mjs build files <number> work    # a number higher than any sent before
node tools/deploy/ios-mac.mjs sign files work App.ipa
node tools/deploy/testflight.mjs send files/build.json <number> App.ipa
```
