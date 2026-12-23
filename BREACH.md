# What to do in a data breach

This is the operator's written procedure for a breach of learners' data. It says what counts as a breach, how to cut the access, where to look, whom to tell and by when, and what to write down. Why it is built this way is in [docs/decisions.md](docs/decisions.md). Every fact about a law or a provider below cites its record: `sources 9.2` is in [docs/sources.md](docs/sources.md), and `sources 10.6 spec` is in `spec/docs/sources.md`. A request about somebody's data with no breach behind it is [DATA-REQUESTS.md](DATA-REQUESTS.md).

It has two parts:

- **Part 1** fits any copy of the platform, the platform's own project `novatrail` among them: the platform's data, its access and its logs are the same in every copy. If you run a copy ([SELF-HOSTING.md](SELF-HOSTING.md)), read your own project, region and Neon project wherever this part names the platform's.
- **Part 2** is the operator of `novatrail`, ALT EdTech LLC, a Texas company: whom it tells, by when and in what words, by the strictest of the US states' laws and by the GDPR. The operator of a copy writes their own part 2, from the laws that bind them. Part 2 here is no legal advice to anyone else.

**Who keeps it.** The operator keeps it and decides by it. The operator reviews it:

- in the closing task of every epic of `infra` (RUN.md);
- after every breach;
- before a new group of learners: the first child outside the author's family, a new country (`api countries allow`, only once its helplines are recorded in `docs/sources.md` of `spec` and stand in `src/app/helplines.ts` of `app`), the first learner from the EU, the EEA or the United Kingdom.

A task of `infra` that changes what part 1 names keeps part 1 true in the same change: a place of learners' data, a secret, a right, a log.

> **Status, 2026-12-22.** Nobody has gone through it in a real breach. The author learns on the platform, with the adults the operator lets in by a code of `api invite`; of children, only those of the author's family do. The addresses of the authorities in part 2 were read on 2026-12-22; nothing was sent to any of them.

## Part 1. Any copy

### 1. What counts as a breach

A breach is when anyone without the right has read, copied, changed or erased a learner's data, or could have. A secret that opens the data counts too, if it has been where it should not be: a connection string or a key in a chat, a commit, a screenshot, a log or on a lost device. When in doubt, treat it as a breach and open a record of the case. A record may end with "not a breach".

You learn of it from:

- a letter from Google about the project's security. Google sends these to the project's Essential Contacts, category Security, and without a contact to a fallback contact chosen by IAM role: for Security, the Organization Administrator, whom a project with no organization lacks (sources 5.7). So the module makes the address of `TF_VAR_operator_email` the project's contact for Security, `tofu/contacts.tf`. Without that address your copy has no such contact, and the letter may reach nobody; with it, an organization's administrators no longer get the project's letter;
- a letter from Neon, from Firebase or from GitHub, about your account or the repository;
- entries of Admin Activity that neither you nor CI made;
- the alert emails of `tofu/alerts.tf`. A burst of requests or of errors is not a breach in itself, but it is a reason to look;
- a learner, a researcher or anyone else who writes to you.

### 2. Where learners' data is and what opens it

| Where | What of learners | What opens it |
|---|---|---|
| Neon, the project's branch `production`: the database `api` and the store of OpenFGA, the database `openfga`, with Neon's history window, which keeps earlier states for restores | the account — its ID, the sign-in service's UID, the owner's statement that they are an adult, the PIN's hash —, the consents and what stays of a child's consent after it ends, the profiles, the attempts, the lesson runs, the goals, the learner model and the history of its map, the portrait's letters, the problem reports with the words an adult wrote ([`api` v0.1.106](https://github.com/altnovatrail/api/blob/v0.1.106/docs/architecture.md)), and, for a profile whose keeping of works is switched on, its stored works — the history of writing and the picture of the strokes of handwriting or of a drawing, the last one of each attempt | the passwords of the Neon roles, inside four connection strings; the operator's Neon account |
| Secret Manager: `api-database-url` and `api-openfga-database-url`, the pooler's strings, and `api-migrate-database-url` and `api-migrate-openfga-database-url`, the direct ones | the four connection strings | `api-run`, the account the service and every job of `api` run as; `api-deploy`, which may run the jobs as `api-run`, from the GitHub environment `production` alone (`tofu/identities.tf`); the operator's own Google account, in Cloud Shell; `infra-config`, which CI applies the configuration as, administers Secret Manager (`tofu/bootstrap.sh`) |
| Firebase Authentication, in the same project | the email, the name and the picture of each owner's Google account, by UID, and of whoever signed in and made no account, for 30 days | `api-run`, by the role `signInUsers`: it reads, updates and deletes users; the operator, in the Firebase console |
| the operator's bucket, `operator_bucket` of `tofu/production.auto.tfvars` (`novatrail-operator` on the platform), in the project's region | the files of the samples page — samples of handwriting of adults and children —, the scans of their forms, which carry names and signatures, the organizers' records and the runner's reports; under `requests/`, the operator's log of the requests about data, which names nobody | the measurement organizer, who reads, writes and erases under `measure/` and `child/`, and the eval-set organizer, under `eval-set/`, each by their Google account; both list the names in the whole bucket; `upload-measure` and `upload-eval-set`, which only create objects under the upload prefixes: an upload page signed as one of them lets whoever holds it upload, not read, for at most 12 hours; `infra-config`, which reads, writes and erases every object and may change the bucket's policy through `roles/firebase.admin`, and may run a Cloud Run job as any service account of the project; the project's owners, through `legacyBucketOwner`, who list the names, create and erase objects and may change the bucket's policy, so give themselves a read |
| on the platform alone, until the operator deletes it (Д38): the bucket `novatrail-consent-forms`, beside the operator's bucket, which neither `bootstrap.sh` nor the configuration keeps any more | whatever scans of parents' consent forms an earlier `api` put there, under `consent-forms/`; `api` writes there no more, since a parent's consent is the owner's mark | `api-run`, by the custom role `consentFormsWriter`, which creates and erases under `consent-forms/` and reads none; the operator, who reads and lists them by their Google account; `infra-config`, as for the operator's bucket; the project's owners, as for the operator's bucket |
| Anthropic, the provider of platform AI, where the deployment opens it | what goes to the AI for a call: the work — a picture, a crop or a text, the photo of a page of a task from paper and the learner's words about the page among them — and the task's data, never an identifier, a pseudonym or the adult's data. On `novatrail` the organization keeps them "On · 30 days", the provider's usual retention, deletion within 30 days (sources 2.9 spec), as the privacy policy tells the adult. Only the works of adults go there while the deployment's facts admit adults alone | Anthropic; whoever holds the organization at Anthropic. The key `api-anthropic-key` in Secret Manager calls the models and spends by the workspace's limit: `api-run` reads it, as do `infra-config` and the operator, as for the connection strings |
| the operator's mailbox, Gmail, outside the project | the letters people write to the operator and the answers, kept a year: the sender's email address, and what they wrote | the operator's Google account of that mailbox |
| the platform's logs | no learner's identifier or IP address and no content: the request logs are excluded, and the log of `api` holds neither email nor UID ([`api` v0.1.22](https://github.com/altnovatrail/api/blob/v0.1.22/docs/architecture.md)). The audit of the reads of the secrets holds the reader's email and address: those of `api-run`, CI's accounts, the eval jobs from GitHub's runners and the operator | — |
| Firebase's own logs | IP addresses: Firebase Auth keeps them a few weeks, Firebase Hosting a few months (П-9) | Google |

A learner's work on their own device is the device's, not the platform's; on the server there are only the stored works of the profiles whose keeping is switched on, in the database `api`.

### 3. Cut the access

Do only the steps that match what leaked, and write each into the record with its time.

**A connection string leaked, or you cannot rule it out.** All four strings carry a password of a Neon role, and the steps go in this order:

1. In the Neon console, reset the password of the role the string names: on the branch `production`, and on every other branch where the role is. A reset takes effect at once, it is per branch, and the old password stops working "on the next connection" (sources 3.12). From now on `api` cannot open a new connection until step 4.
2. End the sessions already open. A reset does not end them, and a restart of the compute does: "Restarting a compute interrupts any connections currently using the compute" — the console's Postgres database → Computes → Restart compute (sources 3.12). Restart the compute of each branch from step 1.
3. Put the new string into each secret whose string names this role, as a new version, typed and never shown, as at the first deployment. A role is in two secrets — the pooler's string and the direct one, `api-migrate-…` —, and each gets its own string from the Neon console's Connect window:

   ```bash
   read -rs CONN && printf '%s' "$CONN" | gcloud secrets versions add <secret> --data-file=- && unset CONN
   ```

   The string keeps `sslmode=verify-full`.
4. Roll out a new revision of `api` on the same image. The service reads its secrets as environment variables, and those are resolved when an instance starts (sources 3.12). `just deploy-api-facts` with the configuration's outputs does it: a new version of the facts and a revision on the image that takes the traffic, as the operator's guide runs it [without GitHub Actions](SELF-HOSTING.md#10-without-github-actions). A job reads its secrets anew at each run.
5. Disable the old versions: `gcloud secrets versions disable <version> --secret=<secret>`. A disabled version cannot be read, and it can be enabled again (sources 3.12).

**The key of a provider leaked.** Revoke the key in the provider's console at once, so that it calls nothing more; then make a new one, add it as a new version of `api-anthropic-key`, typed and never shown, as [SELF-HOSTING.md](SELF-HOSTING.md#8-your-list) adds the first one, name that version in `api_anthropic_key_version` by a pull request, and disable the old version, as in step 5. Until the merge, platform AI does not answer: close it by withdrawing a fact.

**A right was abused, or an account of the platform acted where it should not.** Read every policy, not only the grant you noticed: the module adds its grants one member at a time (`*_iam_member` in `tofu/`), so an apply leaves alone a grant it does not name. Read them:

```bash
gcloud projects get-iam-policy <project>
gcloud secrets get-iam-policy <secret>                      # each secret of the table of where the data is
gcloud iam service-accounts get-iam-policy <account>        # api-run, api-deploy, infra-config
```

Remove what is not in `tofu/` by hand at once — `gcloud projects remove-iam-policy-binding`, or the console. Give `--member` exactly as the policy prints it: Google may keep a person's address with capitals, and a removal by the address in lower case finds no binding and removes nothing (measurements 3.7, 3.8). If the grant is in `tofu/`, remove it there too, or the next apply puts it back. Admin Activity shows who made each grant. To stop CI from deploying meanwhile, `gh workflow disable deploy.yml`.

**A person's access to the operator's bucket must end** — an organizer's or the operator's account was taken, or a person no longer has the role. `tofu/bootstrap.sh` holds the bucket's whole policy and the policy of each upload service account, so run it, as the guide's [bootstrap](SELF-HOSTING.md#4-bootstrap) does, with that person's variable set to `none`: `BOOTSTRAP_MEASURE_ORGANIZER` or `BOOTSTRAP_EVAL_SET_ORGANIZER`. It takes back their bindings in the bucket and their right to sign as their upload service account, and whatever else the policies hold that the script does not name. The script no longer keeps the platform's bucket of the scans: there take the operator's `roles/storage.objectViewer` by hand, `gcloud storage buckets remove-iam-policy-binding gs://novatrail-consent-forms --member=user:<address> --role=roles/storage.objectViewer`, or delete the bucket (Д38). It keeps the owners' binding, `legacyBucketOwner` of `projectOwner:<project>`, without which the script itself is shut out: a person who is an owner of the project keeps their reach to every bucket after `none`, and so does one who holds another role on the project that reaches Cloud Storage, `roles/firebase.admin` or `roles/storage.admin` among them. Read `gcloud projects get-iam-policy <project>` for that person and take every such role, Owner too — `gcloud projects remove-iam-policy-binding <project> --member=user:<address> --role=<role>`, the address as the policy prints it. If the person is the only owner, as the operator of `novatrail` is, grant Owner to another account you hold before you take it from them, so that the project is not left without an owner; if their account was taken, the paragraph below on your own account comes first. Read the policies after it:

```bash
gcloud storage buckets get-iam-policy gs://<operator_bucket>
gcloud storage buckets get-iam-policy gs://novatrail-consent-forms  # the platform's, until it is deleted
gcloud iam service-accounts get-iam-policy upload-measure@<project>.iam.gserviceaccount.com
gcloud iam service-accounts get-iam-policy upload-eval-set@<project>.iam.gserviceaccount.com
```

An upload page that reached the wrong person can only add files, and its policy expires at most 12 hours after it was signed. To stop it sooner, take the upload role from its upload service account by hand — `gcloud storage buckets remove-iam-policy-binding gs://<operator_bucket> --member=serviceAccount:upload-measure@<project>.iam.gserviceaccount.com --role=projects/<project>/roles/bucketUploader --all`, or `upload-eval-set` —, and run the script again only once the page has expired, since it grants the role back. Checked on the project on 2026-11-17: the next form of a page already signed was refused at once, `403 AccessDenied`, and once the script granted the role back, the same page uploaded again within a second. Erase what the page uploaded. Through `roles/firebase.admin` CI reads every object of every bucket of the project: to stop CI meanwhile, `gh workflow disable deploy.yml`.

**Your own Google, Neon or GitHub account was taken.** Change its password, sign out every session, check its second factor, and then go through the places of learners' data, in the table above, that this account opens.

**Last resort.** `api_serving = false` in `tofu/production.auto.tfvars` and an apply remove the service of `api`: the platform stops for everyone until it comes back. The deployment refuses a plan that deletes, so the merge alone does not do it: once its job `Configuration` has stopped and named the service among what goes, run it by hand with the right to delete, `gh workflow run deploy.yml -f destroy=true`. To bring it back, set it to `true`, apply and then run `just deploy-api` at once. The apply makes the service from `api_image`, the image of the first deployment, and `just deploy-api` moves it to the release of the list.

### 4. Find out what happened

- **Admin Activity** — `_Required`, 400 days. It shows who changed IAM, who added or disabled a secret's version (sources 2.6), who made a key of a service account, and who changed the pool or its provider, each with the caller's email and IP address:

  ```bash
  gcloud logging read 'logName="projects/<project>/logs/cloudaudit.googleapis.com%2Factivity"' --project=<project> --freshness=400d
  ```

- **Who read a secret's version** — Data Access audit of Secret Manager, `AccessSecretVersion` and `GetSecretVersion`, 30 days in the bucket of the project's region: the module turns on these reads and no other Data Access, and every sink lets them through (sources 2.6). An entry holds the caller's email and IP address (sources 2.3); a read by `api-run` comes from the address `private`. A read by anyone but `api-run`, CI's accounts, the eval jobs of `modules` and `tutor` — a principal of the pool `github-eval`, reading an eval key, from a GitHub runner — and the operator is a sign:

  ```bash
  gcloud logging read 'logName="projects/<project>/logs/cloudaudit.googleapis.com%2Fdata_access" AND protoPayload.serviceName="secretmanager.googleapis.com"' --project=<project> --bucket=default-<region> --location=<region> --view=_AllLogs --freshness=30d
  ```

  The entries were checked on the project on 2026-11-17. Whoever may change the logging — `infra-config`, the project's owners — may also hide a read: by the exclusion `data-access-audit` of a sink or by the audit config. Both changes are Admin Activity, `UpdateSink` and `SetIamPolicy` with `auditConfigs`: when the reads show nothing, look there too.
- **What the logs do not show.** No log shows who read, wrote or erased an object of the operator's bucket or of the bucket of the scans: that is Data Access audit of Cloud Storage, which is off, and every sink excludes it, since an upload's entry would hold the address of the adult who sends it (sources 10.4). The erasures of the lifecycle rules are not logged at all. A change of a bucket's settings or policy is Admin Activity.
- **The log of `api`** — 30 days in the project's region: the method, the code, the cause of a refusal and the time of each call, without the body, the address or the UID. Look for bursts and for refusals.
- **Policy Denied** — 30 days: who a policy refused, with their email.
- **GitHub**: `gh run list --workflow deploy.yml` and the deployments of the environment `production`.
- **Neon**: the console's roles and its monitoring. On the Free plan nothing shows afterwards who connected (sources 3.16). The monitoring keeps 1 day of the number of connections, with no role and no address. Active queries, and `pg_stat_activity` in the SQL Editor, show only what runs now, and nothing once the compute has scaled to zero. Postgres logs each connection, but Neon exports its logs only on the Scale plan, and its audit logs come with HIPAA on Scale, by a support request. So treat a connection string that may have leaked as used: reset its role, as above.
- **Firebase Authentication**: the console's users, with the time each was created and last signed in (sources 4.8). An account nobody let in, or a sign-in at a strange time, is a sign.

### 5. Decide what was reached

Write down which places of learners' data, in the table above, were reached, over which period, and which accounts. When nothing narrows it, every account was reached. Write down the date on which the breach was discovered and the date on which you determined that it occurred: the deadlines of part 2 run from one or the other.

### 6. Reach the learners

The database `api` holds no names and no email addresses ([`api` v0.1.106](https://github.com/altnovatrail/api/blob/v0.1.106/docs/architecture.md)). The account row in the database `api` holds the sign-in service's UID. The user with that UID in Firebase Authentication holds the email: the console's list of users, or `firebase auth:export` (sources 4.8).

In the SQL Editor of the Neon project, on the database `api`, the UIDs of everyone, and of those with a stored work alone:

```sql
SELECT auth_uid FROM accounts;

SELECT DISTINCT a.auth_uid
FROM accounts a JOIN profiles p ON p.account_id = a.id JOIN works w ON w.profile_id = p.id;
```

Find each UID in the Firebase console, Authentication → Users, by the search field, and take the address there. If Firebase Authentication itself was reached, take every user of its list instead: it also holds people who signed in and never made an account, up to 30 days after their last sign-in. An account that was deleted since the breach has no user and no address left: count it in the record. The adults who gave samples are not in the database: their organizer has their addresses.

The addresses never go into this repository, into the record or into a conversation with an AI assistant.

Every learner whose data was reached, or may have been, hears of it by email, by the deadline and in the form part 2 names. The letter about a child's data goes to the owner of the account. It says what happened and when, what data were reached, what the operator has done, what the person can do and how to reach the operator; part 2 has its text.

### 7. The record of a case

The operator keeps one record per case, in a closed place of their own, never in this repository, for 5 years after the case is closed. The record holds no name and no address. Its fields:

- the case's number, and when it was opened;
- how you learned of it, and when;
- what happened, as far as you know: the places of learners' data reached, the period, the accounts as a count;
- the dates the breach was discovered and determined;
- each step taken to cut the access, with its time;
- the number of people reached, in all: the platform does not know their states;
- the determination that a breach occurred, or did not, with what it rests on: Arkansas asks that it be kept for 5 years (sources 10.5 spec);
- the notices: to the people — the date, the channel, how many, and how many came back; to each authority, a consumer reporting agency, the media, a processor or the police — the date, what was sent and the receipt;
- the address of the page with the notice, and the days it stood, if there was one;
- a request of the police to delay the notice, if there was one, with its date;
- what changed so that it does not happen again, and the tasks of `infra` that did it;
- when the case was closed.

## Part 2. The operator of `novatrail`

Whoever reads this has a breach. The operator follows the breach laws of all the US states at once, by the strictest, for every learner: nobody is asked for their state, and no state's law is read on the day. If a law here and your own memory differ, do what is written here. There is no lawyer in this procedure; what it could not verify is said at its end.

### 8. The order, by days

**Day 0 is the day the breach was discovered**, not the day you understood it. Write it into the record first: every deadline counts from it. Nothing below waits for a proof of harm, and encryption excuses nothing.

| By | Do |
|---|---|
| day 0–1 | open the record; cut the access; start to find out what happened |
| 72 hours after you became aware | only if a learner from the EU, the EEA or the United Kingdom is among those reached: [the data protection authority](#14-a-learner-from-the-eu-the-eea-or-the-united-kingdom) |
| day 3 | decide [what was reached](#9-what-was-reached-and-whom-it-makes-you-tell) and how many people; choose the day of the letters: as soon as you can, day 25 at the latest, so that five days are left for what goes wrong |
| that week | buy the toll-free number; if a substitute notice is due, have the page for the site made, and pushed nowhere yet |
| the 14th business day, or the day of the letters if sooner | Vermont: the preliminary form, when the table names Vermont |
| the day before the letters | Maryland, when the table names it: its law wants its office told **before** the people |
| the day of the letters | the other authorities of the table, all in this one day; then the letters; then the consumer reporting agencies, if more than 500 people are told; then the page and the media, if a substitute notice is due |
| **day 30** | **the last day for the letters**, and for Texas, Colorado, Washington and Florida |

One day for all the authorities is stricter than some laws ask. North Carolina may be told after the letters, Iowa within 5 business days after them, California within 15 days, Arkansas, Alabama and Arizona by the 45th day after you determined that a breach occurred. That is your reserve if a form does not work on the day. It is no plan.

**The police.** If a law enforcement agency asks you in writing to hold the letters back, hold them for as long as it asks, and write into the record who asked, when and until when. The letter then says that it was delayed for this.

**If you cannot find out everything in time**, send the letter with what you know by day 30 and say what you do not know yet. A second letter may follow.

### 9. What was reached, and whom it makes you tell

**Every person whose data was reached, or may have been, gets the letter**, whatever the data were and whatever the laws say. The authorities depend on the data. Find each kind that was reached, and add up the lists:

| What was reached | The authorities of the table | Substitute notice |
|---|---|---|
| **A.** stored works — the table `works` of the database `api`, or a string that opens that database while the table has a row; works held by a provider of AI; a problem report, or a letter in the operator's mail, that tells of someone's health | all of them | the District of Columbia, New York, North Carolina |
| **B.** samples of a measurement in the operator's bucket, `measure/`, which keep the history of writing, with the names on their forms | Connecticut, Florida, Iowa, Maryland, Nebraska, New York, North Carolina, North Dakota, Washington, and from 2027-01-01 Vermont | New York, North Carolina |
| **C.** scans of signed forms without B: `child/forms/`, `eval-set/forms/`, `eval-set/contributed-forms/`, the old bucket of the scans | North Carolina, North Dakota | North Carolina |
| **D.** anything else: accounts, profiles, answers, the learner model, the names and email addresses of the sign-in service, an AI provider's key | none | none |

Kind A names every authority because nobody reads the works to learn which of them tell of someone's health, and because a work keeps the history of writing, which some laws may count as biometric data. The laws behind each row are in `spec/docs/privacy.md`, the breaches.

**How many people.** The total is one number: everyone reached, by any kind of data, each person once.

- **Accounts and profiles** — the owner of each account, and each child's profile. When nothing narrows the breach, count them all.
- **Users of the sign-in service with no account** — people who signed in and gave no code. If Firebase Authentication was reached, count its users in the Firebase console, not the accounts: the daily job keeps such a user for 30 days.
- **Samples and forms, kinds B and C** — these people are not in the database. Count the signed forms: each names one adult, and a parent's form also stands for one child. The organizer's records name them by writer code.

In the SQL Editor of the Neon project, on the database `api`:

```sql
-- Everyone: the owners, and the children.
SELECT (SELECT count(*) FROM accounts) AS owners,
       (SELECT count(*) FROM profiles WHERE NOT owner) AS children;

-- Those with a stored work: kind A.
SELECT count(DISTINCT p.id) AS people, count(DISTINCT p.account_id) AS accounts
FROM works w JOIN profiles p ON p.id = w.profile_id;
```

Compare the **total** with "from how many" in the table below. The laws count the residents of their own state, and the platform does not know who lives where, so any of the people may live in any state. A form that asks for the number of its residents gets the total and this sentence:

> We do not know the state of residence of the people affected: we do not ask for it. The number given is the total number of people affected, in all places.

### 10. The authorities

When and from how many people each is told is from the laws (sources 10.2–10.52 spec); where a notice goes was read on the authorities' own pages (sources 9.3). Open the page before you send: an address may have moved. Where the last column says **not confirmed**, no page of the office names a way to report a breach: call first, then send the letter by post with a tracking number too.

| Authority | From how many | By when | Where |
|---|---|---|---|
| **Maryland**, Office of the Attorney General | 1 | before the letters | `Idtheft@oag.maryland.gov`; questions (410) 576-6574 |
| **Vermont**, Attorney General | 1 | the 14th business day, or with the letters if sooner; then again with the letters | first [the preliminary form](https://ago.vermont.gov/form/vermont-state-security-breach-preliminary-reporting-form), then [the form](https://ago.vermont.gov/form/vermont-state-security-breach-reporting-form) with the number and a copy of the letter; `ago.securitybreach@vermont.gov` |
| **Connecticut**, Attorney General | 1 | with the letters | [the page](https://portal.ct.gov/ag/sections/privacy/reporting-a-data-breach) leads to the form; what comes later, `ag.breach@ct.gov` |
| **Montana**, Attorney General | 1 | with the letters | `ocpdatabreach@mt.gov`: a copy of the letter, the day and the way it was sent, the number |
| **Nebraska**, Attorney General | 1 | with the letters | [the page](https://protectthegoodlife.nebraska.gov/data-breach-notification) leads to the form |
| **New York**, three offices: the Attorney General, the Department of State, the Division of State Police | 1 | with the letters | [the page](https://ag.ny.gov/resources/organizations/data-breach-reporting) leads to the portal; ask at 1-800-771-7755 whether it reaches the other two offices: **not confirmed**. With a copy of the letter |
| **North Carolina**, Consumer Protection Division | 1 | with the letters, or soon after | [the page](https://ncdoj.gov/protecting-consumers/protecting-your-identity/protect-your-business-from-id-theft/report-a-security-breach/) with the form |
| **District of Columbia**, Office of the Attorney General | 50 | with the letters | `databreach@dc.gov`, 202-442-9828; [what it asks for](https://oag.dc.gov/about-oag/laws-legal-opinions/requirements-districts-data-breach-notification) |
| **Texas**, Attorney General | 250 | day 30 | [the page](https://www.texasattorneygeneral.gov/consumer-protection/data-breach-reporting) leads to the form, the only way the law takes |
| **North Dakota**, Attorney General | 251 | with the letters | by post or email; 600 E. Boulevard Ave Dept. 125, Bismarck, ND 58505, (701) 328-2210; the email **not confirmed** |
| **Oregon**, Attorney General | 251 | with the letters | [the form](https://justice.oregon.gov/consumer/DataBreach/Home/Submit) or `databreach@doj.oregon.gov` |
| **Colorado**, Attorney General | 500 | day 30 | [the form](https://coag.gov/data-breach-notification-report-form/); `databreach@coag.gov` |
| **Florida**, Department of Legal Affairs | 500 | day 30 | Office of the Attorney General, PL-01, The Capitol, Tallahassee, FL 32399-1050: **not confirmed** |
| **Washington**, Attorney General | 501 | day 30 | [the form](https://fortress.wa.gov/atg/formhandler/ago/databreachnotificationform.aspx) |
| **Delaware**, Attorney General | 501 | with the letters | [the page](https://attorneygeneral.delaware.gov/fraud/cpu/securitybreachnotification/) with the form |
| **Illinois**, Attorney General | 501 | with the letters | `databreach@ilag.gov`; [what it asks for](https://illinoisattorneygeneral.gov/consumer-protection/for-businesses/data-breach/) |
| **Rhode Island**, Attorney General | 501 | with the letters | 150 South Main Street, Providence, RI 02903, (401) 274-4400: **not confirmed** |
| **California**, Attorney General | 501 | 15 days after the letters | [the form](https://oag.ca.gov/privacy/databreach/report-a-breach): one sample letter with nobody's data in it |
| **Iowa**, consumer protection division | 501 | 5 business days after the letters | `databreach@ag.iowa.gov`, 515-281-5926 |
| **Arkansas**, Attorney General | 1,001 | with the letters, or the 45th day after you determined the breach if sooner | [the form](https://arkansasag.gov/divisions/public-protection/identity/security-or-data-breach/data-breach-reporting-form/) |
| **Alabama**, Attorney General | 1,001 | the 45th day after you determined the breach | [the page](https://www.alabamaag.gov/data-breach-notification/) with the form |
| **Arizona**, Attorney General and Department of Homeland Security | 1,001 | the 45th day after you determined the breach | [the Attorney General's form](https://www.azag.gov/consumer/data-breach/notification-form); the same notice to the Department, 1802 W. Jackson Street, #117, Phoenix, AZ 85007, (602) 542-7013: **not confirmed** |
| **Missouri**, Attorney General's Office | 1,001 | without delay | P.O. Box 899, Jefferson City, MO 65102, 573-751-3321: **not confirmed** |

**What to have ready.** Write it once, in a file of your own, and copy it into each form and letter:

1. the operator: name, address, telephone, email, and your own name as the person to ask;
2. what happened, how, and which data were reached — the elements by name, not "some data";
3. the date of the breach or its range, and the date it was discovered;
4. the total number of people, with the sentence above;
5. how many were told, on which day and how: by email;
6. what was done to stop it, and what will be done;
7. whether the police know and whether they asked for a delay;
8. a copy of the letter, with nobody's name or address on it.

Some of these offices publish what they get, and a completed form may become an open record. So write nothing about a person into it.

A notice by email, where no form is given:

> Subject: Notice of a data breach — ALT EdTech LLC
>
> ALT EdTech LLC, [address], runs NovaTrail, an online learning platform. We are giving notice of a breach of the security of our system under your state's law.
>
> [Items 2 to 7.] A copy of the notice to the people affected is attached. We [send it to them on … / sent it on …], by email.
>
> Contact: [your name], [telephone], [email].

Write into the record, for each authority: the day, the way, and the number of the case or the receipt it gave.

### 11. The letter

One letter for everyone, in California's form. It was put together from what the states' laws ask of a letter about the data the platform holds (sources 10.2–10.52 spec), those of Alabama, Arkansas, Connecticut, Delaware, Nebraska, New York, North Dakota and Texas read on their own for it (sources 9.7). Keep its title and its five headings word for word, in plain language and in type of 10 points or larger. Fill in what stands in brackets, and take out what does not apply.

> Subject: **Notice of Data Breach**
>
> [Date of the letter]
>
> NOTICE OF DATA BREACH
>
> **We do not ask you for any personal information in this letter, and we will not ask for any because of it, by email or by telephone. If somebody does so in our name, it is not us. The web addresses below are those of public offices and of the credit reporting agencies, not ours; type them yourself.**
>
> **What Happened?**
>
> On [date], we discovered that [what happened, in plain words, and how]. It happened [on … / between … and …]. In all, [number] people are affected. [We were not asked by law enforcement to delay this notice. / Law enforcement asked us to delay this notice until ….]
>
> **What Information Was Involved?**
>
> [Name every kind that was, or may have been, reached, and whose it is: your own or your child's. For example: the email address, the name and the picture of your Google account; the pseudonym, age category and country of the profile; the answers and the results of tasks; the handwritten works kept on our server, with the history of how they were written.] We do not hold your postal address, your password, your social security number or any payment data.
>
> **What We Are Doing**
>
> [What was done, and when, to stop it and to protect the data from now on.] We have told the authorities the law names. [We do not know yet …, and will write to you again when we do.]
>
> **What You Can Do**
>
> - [What helps against this very breach. For example: be careful with messages that name NovaTrail or your child's pseudonym; switch off keeping works on our server; export or delete your data in the app, in the section for adults.]
> - Remain vigilant: review your account statements and your free credit reports. A free report from each agency is to be had at 1-877-322-8228.
> - You can place a fraud alert, free, with any one of the three consumer reporting agencies, which tells the other two. You can place a security freeze, free, with each of them; the agency asks for your name, address, date of birth and social security number. An agency may charge for its other services.
>   - Equifax, PO Box 105788, Atlanta, GA 30348, 1-800-349-9960, equifax.com
>   - Experian, PO Box 9554, Allen, TX 75013, 1-888-397-3742, experian.com
>   - TransUnion, PO Box 2000, Chester, PA 19016, 1-888-909-8872, transunion.com
> - If you suspect identity theft, report it to the police, to the attorney general of your state and to the Federal Trade Commission. You have the right to file a police report and to get a copy of it.
>
> **For More Information**
>
> Call us, free of charge, at [toll-free number], or [telephone], or write to us: ALT EdTech LLC, [address], [email].
>
> You can learn from these offices how to avoid identity theft, and about fraud alerts and security freezes:
>
> - Federal Trade Commission, 600 Pennsylvania Avenue NW, Washington, DC 20580, 1-877-382-4357, ftc.gov
> - Office of the Attorney General for the District of Columbia, 400 6th Street NW, Washington, DC 20001, (202) 727-3400, oag.dc.gov
> - Office of the Attorney General of Maryland, 200 St. Paul Place, Baltimore, MD 21202, 1-888-743-0023, oag.maryland.gov
> - Office of the New York State Attorney General, The Capitol, Albany, NY 12224, 1-800-771-7755, ag.ny.gov; New York's Division of Consumer Protection, 1-800-697-1220, dos.ny.gov/consumer-protection
> - North Carolina Attorney General's Office, 114 West Edenton Street, Raleigh, NC 27603, (919) 716-6400, ncdoj.gov
> - Rhode Island Office of the Attorney General, 150 South Main Street, Providence, RI 02903, (401) 274-4400, riag.ri.gov
>
> [Your name], ALT EdTech LLC

**Before you send it:**

- The operator's address, telephone and email are those of "Who we are" in the privacy policy in force, the newest text of `spec/legal/texts/privacy-policy/`.
- Give the total number of people, never a number by state: Rhode Island asks for the first, and Illinois forbids the number of its own residents.
- The numbers of the agencies and offices were read on 2026-12-22 (sources 9.4), and another state's page had another number for Equifax. Open each site and check it.
- **The toll-free number** is bought now and not before: a US toll-free number from any telephone provider, forwarded to the operator's telephone. Wyoming asks for it, and asks that a caller learn from it how to reach the consumer reporting agencies (sources 10.52 spec), so record a voicemail greeting that names the three with their numbers. It costs money every month. Keep it until the case is closed.

**How it is sent:**

- as plain text, with the web addresses as they stand in the text above and no link made of them. Vermont takes an email only when it has no link to a request for personal information and warns of it conspicuously (sources 10.47 spec): so never add the address of a form, of a freeze or of our own sign-in;
- by email, from the operator's mailbox, to the address of the account's owner, found as part 1 says. A child has no address here, so the letter about a child's data goes to the owner of the account. A person who gave samples or signed a form gets it at the address the organizer has for them;
- one message to one person. Never put several addresses into one message, not even hidden: a wrong field shows every learner's address to all the others;
- Gmail stops at 500 messages a day (sources 9.6). With more people than that, begin on an earlier day;
- a letter that comes back: note the count in the record, and try the other address you may have. If you have none, the page on the site is what is left: post it, as the next section says, whatever was reached.

### 12. The substitute notice: the District of Columbia, New York and North Carolina

These three take an email letter only from a person who agreed to get such notices by email, and the operator asks nobody for that. Their laws give another way for whoever has neither a postal address nor that agreement, and it has three parts. New York's are in sources 9.7, the other two's in sources 10.10 spec and 10.35 spec. Do all three when the table of what was reached names it:

1. **The same letter by email**, as above. Nothing is added to it.
2. **The notice on the site.** A page of the app's site with the text of the letter, without "you" where it speaks to one person, and a link to it, "Notice of Data Breach", on the first screen a visitor sees before signing in. It is a small release of `app`, and **`app` is a public repository: a pushed branch tells the world of the breach**. So in the first week start a session of Claude Code in `app` with these two sentences and the text, have it make and check the page, and let it push nothing. On the day of the letters, once Maryland has been told and the letters are out, have it push and release, and take the release into the list here with `just pin-app`. If the police asked for a delay, the page waits as the letters do. Leave the page up for 45 days at least: these three laws name no period, and 45 days is the longest that another state's law asks of such a page (sources 10.4 spec).
3. **A message to the major media** of the three places, the day the letters go: the newsroom of one large newspaper and of one large broadcaster in each, at the address its own site gives for news. The text is the letter with this above it:

   > ALT EdTech LLC, which runs the online learning platform NovaTrail, gives this notice of a data breach to residents of [the District of Columbia / New York / North Carolina] who may be affected, as the law of [place] asks. The full notice is at [address of the page].

And tell New York's Attorney General, in the notice to that office:

> We give substitute notice. We hold no postal address of the persons affected, and they have not consented to receive notices in electronic form; we hold only their email addresses. We have therefore sent the notice by email, posted it at [address of the page] and notified major statewide media.

### 13. More than 500 people: the consumer reporting agencies

When more than 500 people are told, tell Equifax, Experian and TransUnion on the day of the letters. Rhode Island's threshold is the lowest of the laws the platform's data reach (sources 10.41 spec); the other states begin at 1,000 or more. No page was found that says where an agency takes such a notice. Send it by post to the three addresses in the letter, and ask at the three numbers for an address for business notices:

> ALT EdTech LLC will notify / has notified about [number] people of a breach of the security of its system. The notices go by email on [date]. No social security numbers or financial accounts were involved. A copy of the notice is attached. Contact: [name], [telephone], [email].

### 14. A learner from the EU, the EEA or the United Kingdom

`api` lets in nobody from there until the operator has appointed representatives. If such a person is reached all the same — a learner after that day, a volunteer, an account with a wrong country —, the GDPR adds this to everything above (sources 9.2):

- **72 hours** after you became aware of the breach, tell the data protection authority. Only a breach "unlikely to result in a risk to the rights and freedoms of natural persons" is not told, and then the record says why. Later than 72 hours, tell it all the same, with the reasons for the delay. Do not wait to know everything: the law lets you send the rest in parts.
- **What it holds:** the nature of the breach, with the kinds and the approximate numbers of people and of records; whom to ask, with contacts; the likely consequences; what was done and what will be.
- **Which authority.** For the United Kingdom, the Information Commission. For the EU and the EEA, the authority of the country where the people affected live, one notice to each such country; the representative, once appointed, helps with it. The site of each authority has its form. This procedure names none, since no country is open yet: the task that opens the first one writes them here, and sees first that the country's helplines are recorded and in `app`.
- **The people** hear "without undue delay" when the risk to them is high. The letter above has what the law asks, once "What Happened?" also says what may come of the breach for them. Do not wait for day 30: send it as soon as it is ready.
- **The record** of part 1 is also the record this law asks for. It is kept for every breach, told or not.

### 15. What stands behind this, and what is not verified

- **Children.** The breach laws that were read have no rule of their own for a child's data. The letter goes to the adult of the account.
- **Texas and an email alone.** Texas takes electronic mail when the sender "does not have sufficient contact information" (sources 9.1), and the operator has no postal address of anyone. That this is what those words mean is the operator's reading, not a lawyer's.
- **Own procedures.** The laws of Texas and of most other states take a notice by one's own written procedures, if it keeps their deadlines (sources 9.1; sources 10.1 spec). This document is meant to be such procedures. Whether a law counts it so is not verified.
- **The history of writing** may or may not be biometric data under these laws. This procedure takes it as such.
- **The ways to report** marked "not confirmed" in the table of the authorities, and where the consumer reporting agencies take a notice.
- **The law of the US Virgin Islands** could not be read (sources 10.55 spec).
- **The penalties in Texas**: $2,000 to $50,000 for a violation; for people not told, up to $100 for each person and each day, and at most $250,000 for one breach (sources 9.1).
