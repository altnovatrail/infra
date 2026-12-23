---
paths:
  - "tofu/**"
---

# The configuration in `tofu/`

The root module in `tofu/` describes the platform's project in OpenTofu, and `tofu/bootstrap.sh` makes the project, its state bucket, the federated pool and the identity the configuration is applied as, once, with the operator's own rights, and the operator's bucket with all its access: the addresses of the people who hold it come from `BOOTSTRAP_MEASURE_ORGANIZER` and `BOOTSTRAP_EVAL_SET_ORGANIZER`, never from a file. It deletes nothing, and leaves a bucket, a role or a binding it does not name as it is.

`just tf-check` is what CI runs on the module: its format, an init with no backend that installs the providers by the lock file, a validate, and the tests, which run on mock providers with `tofu/tests/terraform.tfvars` and need no credential. Before them it holds five lists: every log sink in the one list of `tofu/logging.tf`, every grant on the project in the one list of `tofu/identities.tf`, every type of resource and data named by a role `bootstrap.sh` gives, every variable set in `tofu/tests/terraform.tfvars`, a variable with a default set to `null`, and every resource, data source and output of the module in the list of the copy's test, `tofu/tests/copy.tftest.hcl`, and nothing else there. `just tf-fmt` formats the module in place. `just ci-tf-apply-test` tests the recipe of the apply by the real OpenTofu on a small module: that a plan which deletes or replaces is refused unless told otherwise. `tofu/bootstrap.sh` is checked by `just ci-shellcheck` and by `just bootstrap-test`, against a stand-in `gcloud` with synthetic values; a change to it runs again by the operator before the merge that needs it.

A task that touches `tofu/` ends with `just tf-check` green, and one that touches `bootstrap.sh` with `ci-shellcheck` and `bootstrap-test` too; CI runs them in the job OpenTofu, in the `toolchain` stage, which adds OpenTofu, ShellCheck and actionlint to the core, through `spec/tools/toolchain/toolchain.sh`. A change to `tofu/variables.tf` also runs the list's checks, `just deploy-check origin/main`: its default names `api`'s service. So does a change to `tofu/production.auto.tfvars` or `tofu/ci.env`, which give the service's region, name and project number, but CI does not run the checks for them — a fork's first pull request changes them alone — so the task runs them by hand; CI runs them for the line `api_admission_rung` of the values, which the list's rung is held to.

A change that moves where learners' data are or what opens them — a store, a secret, an account or its right, a log or its exclusion — edits part 1 of [BREACH.md](../../BREACH.md) in the same change: its table of where the data are, how to cut the access and what the logs show.
