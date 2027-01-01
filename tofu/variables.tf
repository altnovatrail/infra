# What a deployment says about itself. The platform's values come in a file of their own when its
# project is created; a self-hosted copy gives its own. Each part of the configuration
# brings the variables it needs.

variable "project_id" {
  description = "The Google Cloud project that holds every resource here, and the Firebase project too. The app's address, <project>.web.app, is named after it."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,20}[a-z0-9]$", var.project_id))
    error_message = "project_id is a project id of 6 to 22 lowercase letters, digits and hyphens, starting with a letter and not ending with a hyphen: the widgets' site, <project>-widgets, keeps within the 30 characters of a Hosting site's ID."
  }
}

variable "region" {
  description = "Where everything this configuration keeps in a region lives: the services and jobs, the images, the secrets' replicas, the logs and the traces. The platform's is us-east4; a self-hosted copy chooses its own."
  type        = string

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "region is the name of a Google Cloud region, such as us-east4."
  }
}

variable "log_retention_days" {
  description = "How many days the logs in the region's bucket are kept. The platform's are 30; the audit in _Required is kept 400 days, which nothing here can change."
  type        = number
  default     = 30
  nullable    = false

  validation {
    condition     = var.log_retention_days >= 1 && var.log_retention_days <= 3650 && floor(var.log_retention_days) == var.log_retention_days
    error_message = "log_retention_days is a whole number of days, from 1 to 3650."
  }
}

variable "api_service_name" {
  description = "The name of api's Cloud Run service, which the alerts filter its metrics by, and the prefix of its jobs and its identities, which take up to ten characters more of 30."
  type        = string
  default     = "api"
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,18}[a-z0-9]$", var.api_service_name))
    error_message = "api_service_name is 2 to 20 lowercase letters, digits and hyphens, starting with a letter and ending with a letter or digit: Cloud Run names a service so, and its identities take up to ten characters more, of 30."
  }
}

# The images. A deployment pushes one image per release of api, so the most recent few are the
# serving one and those a new revision might still stand on.

variable "keep_images" {
  description = "How many of the most recent image versions survive the cleanup, whatever their age."
  type        = number
  default     = 5
  nullable    = false

  validation {
    condition     = var.keep_images >= 1 && floor(var.keep_images) == var.keep_images
    error_message = "keep_images is a whole number, at least one: the serving image is the most recent."
  }
}

variable "image_max_age" {
  description = "How old an image version with no tag may get before the cleanup deletes it, unless it is one of the most recent ones. A duration as Artifact Registry takes it: a whole number of s, m, h or d."
  type        = string
  default     = "30d"
  nullable    = false

  validation {
    condition     = can(regex("^[1-9][0-9]*[smhd]$", var.image_max_age))
    error_message = "image_max_age is a whole number of seconds, minutes, hours or days, such as 30d or 720h."
  }
}

# The spend alert.

variable "billing_account" {
  description = "The billing account the project pays through; the spend alert is made on it. It names the account that pays, so it is not written beside the deployment's other values and arrives from the environment, as TF_VAR_billing_account."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[0-9A-Z]{6}-[0-9A-Z]{6}-[0-9A-Z]{6}$", var.billing_account))
    error_message = "billing_account is the id of a billing account, which reads like 01ABCD-234567-89EFGH, and it comes from TF_VAR_billing_account."
  }
}

variable "budget_amount" {
  description = "The monthly spend, in whole units of budget_currency, the spend alert is measured against. An alert and not a cap: nothing stops a project at a number."
  type        = string

  validation {
    condition     = can(regex("^[1-9][0-9]*$", var.budget_amount))
    error_message = "budget_amount is a whole number of units, at least one."
  }
}

variable "budget_currency" {
  description = "The currency of the spend alert, as an ISO 4217 code: the billing account's own, which is what the amount is measured in."
  type        = string

  validation {
    condition     = can(regex("^[A-Z]{3}$", var.budget_currency))
    error_message = "budget_currency is a three-letter currency code, such as USD."
  }
}

# The alerts on Cloud Run's built-in metrics.

variable "operator_email" {
  description = "The address the alerts are mailed to, and the project's contact for Google's security notifications. Empty means neither. It is a person's address, so it is not written in this repository: it arrives from the environment, as TF_VAR_operator_email."
  type        = string
  default     = ""
  sensitive   = true
  nullable    = false

  validation {
    condition     = var.operator_email == "" || can(regex("^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$", var.operator_email))
    error_message = "operator_email is empty, or an email address."
  }
}

variable "load_alert_per_minute" {
  description = "Requests a minute to api, all its revisions together and on average over five minutes, past which the load alert is mailed."
  type        = number
  default     = 300
  nullable    = false

  validation {
    condition     = var.load_alert_per_minute > 0
    error_message = "load_alert_per_minute is more than zero."
  }
}

variable "error_alert_per_minute" {
  description = "Answers of the 5xx class a minute from api, on average over five minutes, past which the error alert is mailed."
  type        = number
  default     = 1
  nullable    = false

  validation {
    condition     = var.error_alert_per_minute > 0
    error_message = "error_alert_per_minute is more than zero."
  }
}

# api's service and jobs.

variable "api_serving" {
  description = "Whether api's service is made: once api_image has made the jobs and the first deployment has run the check of the configuration and the migrations with them. Until then there are jobs and no service, so the first revision starts on a database already migrated."
  type        = bool
  default     = false
  nullable    = false

  validation {
    condition     = !var.api_serving || var.api_image != null
    error_message = "api_serving needs api_image: the service is made with the first image, after the jobs."
  }
}

variable "api_image" {
  description = "The image api's service and jobs are made with, by digest, from this project's registry: the one the first deployment pushed. Until it is given there is neither service nor jobs. Once they exist, the deployment owns which image they run, and changing this moves nothing."
  type        = string
  default     = null

  validation {
    condition     = var.api_image == null || can(regex("^${var.region}-docker\\.pkg\\.dev/${var.project_id}/images/[a-z0-9][a-z0-9._/-]*@sha256:[0-9a-f]{64}$", var.api_image))
    error_message = "api_image is an image of this project's repository images, in its region, named by digest, never by tag: a tag can be moved under a running service."
  }
}

variable "api_jobs" {
  description = "api's jobs, by name: the arguments of the command each runs, the secrets it reads as files, by the variable api reads each from and the secret's id, how long it may take, for a job that runs by the clock its schedule in cron's form, UTC, every day and no longer than 3000s a run, and for a job the deployment runs its part in it: check, before the migrations; migrate; or after, once the new revision takes all traffic. A job with neither a schedule nor a part is run by the operator's hand alone. Only commands api's release has go here."
  type = map(object({
    args     = list(string)
    secrets  = optional(map(string), {})
    timeout  = optional(string, "600s")
    schedule = optional(string)
    deploy   = optional(string)
  }))
  nullable = false

  # The jobs api's binary has (README api). check checks the deployment's facts and rung for
  # admission to AI, before the migrations, and reads no database: the configuration gives it the
  # facts and the rung itself. migrate applies the migrations of both databases with
  # each deployment. sweep is the daily pass that finishes the deletions a request left and deletes
  # what is past its term: by the clock, at 09:00 UTC, night in every time zone of the US, where the
  # platform's learners are. A pass runs 9 minutes at most, sweep's -for, and reads what
  # serve opens: the pooler's strings, the service's own secrets. after is the pass the deployment
  # runs once the new revision takes all traffic: it closes "unchecked" what is open on packages the
  # image no longer gives, and "task_stopped" what is open on the stopped tasks. It reads api's pooler's string alone, the service's own
  # secret, and the packages at the image's API_PACKAGES_DIR, and its pass runs 9 minutes at most,
  # as sweep's does. tasks is the operator's, run by hand: by itself it lists the adults' reports of
  # tasks and the tasks stopped, and with other arguments, given to one execution, it stops a task.
  # It lists by default, so that an execution with no arguments of its own changes nothing. A stop
  # closes what is open on the task, as after does, so it has after's secret, packages and time.
  default = {
    check = {
      args   = ["check"]
      deploy = "check"
    }
    migrate = {
      args   = ["migrate"]
      deploy = "migrate"
      secrets = {
        API_MIGRATE_DATABASE_URL         = "api-migrate-database-url"
        API_MIGRATE_OPENFGA_DATABASE_URL = "api-migrate-openfga-database-url"
      }
    }
    after = {
      args    = ["after"]
      deploy  = "after"
      timeout = "900s"
      secrets = {
        API_DATABASE_URL = "api-database-url"
      }
    }
    sweep = {
      args     = ["sweep"]
      schedule = "0 9 * * *"
      timeout  = "900s"
      secrets = {
        API_DATABASE_URL         = "api-database-url"
        API_OPENFGA_DATABASE_URL = "api-openfga-database-url"
      }
    }
    tasks = {
      args    = ["tasks", "list"]
      timeout = "900s"
      secrets = {
        API_DATABASE_URL = "api-database-url"
      }
    }
  }

  validation {
    condition     = alltrue([for name, job in var.api_jobs : can(regex("^[a-z][a-z0-9-]{0,18}[a-z0-9]$", name))])
    error_message = "A job's name is 2 to 20 lowercase letters, digits and hyphens, starting with a letter: it is the end of the job's name in Cloud Run."
  }

  validation {
    condition     = alltrue(flatten([for job in values(var.api_jobs) : [for variable, secret in job.secrets : can(regex("^API_[A-Z0-9_]+$", variable)) && can(regex("^[a-z][a-z0-9-]{0,62}$", secret))]]))
    error_message = "A job's secrets name api's variable, API_ and capitals, and the secret's id, lowercase letters, digits and hyphens."
  }

  validation {
    condition     = alltrue([for job in values(var.api_jobs) : length(job.args) > 0 && can(regex("^[1-9][0-9]*s$", job.timeout)) && try(tonumber(trimsuffix(job.timeout, "s")) <= 604800, false)])
    error_message = "A job names its command, and its timeout is a whole number of seconds up to 604800s, Cloud Run's 168 hours, such as 600s."
  }

  # The deployment runs a job of check, migrate and after in its turn; the clock or the operator runs
  # the others. A job of the deployment that ran by the clock as well would run outside its order.
  validation {
    condition     = alltrue([for job in values(var.api_jobs) : job.deploy == null || (contains(["check", "migrate", "after"], coalesce(job.deploy, "-")) && job.schedule == null)])
    error_message = "A job's part in the deployment is check, migrate or after, and a job the deployment runs has no schedule."
  }

  validation {
    condition     = !contains(flatten([for job in values(var.api_jobs) : values(job.secrets)]), "api-admission-facts")
    error_message = "A job's secret is not the deployment facts' secret, api-admission-facts: that one the configuration makes, and the deployment adds its versions."
  }

  # The alert on a job by the clock that did not run looks for an execution in the last 25 hours,
  # and an execution writes its point once it completes (alerts.tf): a job that ran less often than
  # every day, or whose run took an hour, would leave the window empty with nothing missed.
  validation {
    condition     = alltrue([for job in values(var.api_jobs) : job.schedule == null || (can(regex("^\\S+ \\S+ \\* \\* \\*$", coalesce(job.schedule, "-"))) && try(tonumber(trimsuffix(job.timeout, "s")) <= 3000, false))])
    error_message = "A job by the clock runs every day, its schedule's day of the month, month and day of the week all *, and may take 3000s at most: the alert on a run that did not happen looks 25 hours back."
  }

  # A job of the check gets the facts' volume, admission-facts, and API_ADMISSION_FACTS_FILE and
  # API_ADMISSION_RUNG from the configuration itself: a secret of its own by those names would give
  # it two of each, which Cloud Run refuses at the apply.
  validation {
    condition     = alltrue([for job in values(var.api_jobs) : !contains(values(job.secrets), "admission-facts") && length(setintersection(keys(job.secrets), ["API_ADMISSION_FACTS", "API_ADMISSION_RUNG"])) == 0])
    error_message = "A job's secret is not named admission-facts, nor read as API_ADMISSION_FACTS or API_ADMISSION_RUNG: those are the facts' volume and variables the configuration sets."
  }
}

variable "api_max_instances" {
  description = "How many instances of api may run at once."
  type        = number
  default     = 1
  nullable    = false

  validation {
    condition     = var.api_max_instances >= 1 && floor(var.api_max_instances) == var.api_max_instances
    error_message = "api_max_instances is a whole number, at least one."
  }
}

variable "api_concurrency" {
  description = "How many requests one instance of api serves at a time."
  type        = number
  default     = 40
  nullable    = false

  validation {
    condition     = var.api_concurrency >= 1 && var.api_concurrency <= 1000
    error_message = "api_concurrency is between 1 and 1000, the platform's limit."
  }
}

variable "api_cpu" {
  description = "CPU of api's container, in whole vCPUs, as the platform takes them: 1, 2, or 1000m, 2000m."
  type        = string
  default     = "1"
  nullable    = false

  validation {
    condition     = contains(["1", "2", "4", "6", "8", "1000m", "2000m", "4000m", "6000m", "8000m"], var.api_cpu)
    error_message = "api_cpu is 1, 2, 4, 6 or 8 vCPUs, as Cloud Run takes them, or the same in thousandths: 1000m to 8000m."
  }
}

variable "api_memory" {
  description = "Memory of api's container, in Mi or Gi. Nine tenths of it is the soft limit the Go runtime is told."
  type        = string
  default     = "1Gi"
  nullable    = false

  validation {
    condition     = can(regex("^[1-9][0-9]*(Mi|Gi)$", var.api_memory))
    error_message = "api_memory is a whole number of Mi or Gi, such as 1Gi."
  }

  # Cloud Run asks at least 2 GiB with 4 vCPUs and 4 GiB with 6 or 8.
  validation {
    condition = !can(regex("^[1-9][0-9]*(Mi|Gi)$", var.api_memory)) || (
      tonumber(regex("^[0-9]+", var.api_memory)) * (endswith(var.api_memory, "Gi") ? 1024 : 1) >=
      lookup({ "4" = 2048, "4000m" = 2048, "6" = 4096, "6000m" = 4096, "8" = 4096, "8000m" = 4096 }, var.api_cpu, 0)
    )
    error_message = "api_memory is at least 2Gi with 4 vCPUs and at least 4Gi with 6 or 8, as Cloud Run asks."
  }
}

variable "api_request_timeout" {
  description = "How long a request to api may take before the platform cuts it off: as long as api's own write timeout, API_HTTP_WRITE_TIMEOUT, at its default, which is over the deadline of api's longest methods."
  type        = string
  default     = "330s"
  nullable    = false

  validation {
    condition     = can(regex("^[1-9][0-9]*s$", var.api_request_timeout)) && try(tonumber(trimsuffix(var.api_request_timeout, "s")) <= 3600, false)
    error_message = "api_request_timeout is a whole number of seconds up to 3600s, Cloud Run's limit, such as 120s."
  }
}

variable "api_shell_origins" {
  description = "The exact origins of the native shells app runs in, API_SHELL_ORIGINS of the service, which api answers CORS for beside the site's: [\"capacitor://localhost\"] for a deployment with the app for iOS, the origin of every app on Capacitor there. Empty, the variable is not set and no shell reaches api. An api older than the one that brings it ignores it."
  type        = list(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for origin in var.api_shell_origins : can(regex("^capacitor://[a-z0-9]([a-z0-9.-]*[a-z0-9])?$", origin))]) && length(distinct(var.api_shell_origins)) == length(var.api_shell_origins)
    error_message = "api_shell_origins lists exact origins of the scheme capacitor, such as capacitor://localhost, in lowercase, with no port, path or *, none twice."
  }
}

# Platform AI on the deployment: the lowest admission rung, the mode of reading, the catalog's list
# of modules and the platform's key of Anthropic, which the service and the jobs of the check are
# told.

variable "api_admission_rung" {
  description = "The lowest admission rung of api's models, API_ADMISSION_RUNG of the service and of the jobs of the check: full, or author, the models checked on one person's handwriting, where the author alone learns or the privacy policy tells the adults so, as on novatrail; facts that name a category under 18 take full. The list's admission.rung names the same, and the list's check holds the two equal."
  type        = string
  default     = "full"
  nullable    = false

  validation {
    condition     = contains(["author", "full"], var.api_admission_rung)
    error_message = "api_admission_rung is author or full, the rungs of tutor's rule of admission."
  }
}

variable "api_reading_mode" {
  description = "How tutor reads the handwriting of a sheet, API_READING_MODE of the service and of the jobs of the check: single, Claude Haiku 5.5 at medium alone, the default, or pair, two readers whose readings are joined. Either holds at either rung. api reads it from v0.1.58, and api check refuses another value before the migrations."
  type        = string
  default     = "single"
  nullable    = false

  validation {
    condition     = contains(["pair", "single"], var.api_reading_mode)
    error_message = "api_reading_mode is pair or single, the modes of reading api codes."
  }
}

variable "api_catalog_modules" {
  description = "The deployment's list of modules, API_CATALOG_MODULES of the service and of the jobs of the check: the IDs whose current version the catalog may give. Empty, the variable is not set and the catalog gives the whole pinned index. An ID the pinned index of the release does not hold stops api check before the migrations."
  type        = list(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for id in var.api_catalog_modules : can(regex("^[a-z][a-z0-9]*(-[a-z0-9]+)*/[a-z][a-z0-9]*(-[a-z0-9]+)*$", id)) && length(id) <= 128 && !can(regex("(^|/)(con|prn|aux|nul|com[1-9]|lpt[1-9])(/|$)", id))]) && length(distinct(var.api_catalog_modules)) == length(var.api_catalog_modules)
    error_message = "api_catalog_modules lists module IDs, each a module ID of spec's format, such as novatrail/olympiad-tasks-1, none twice."
  }
}

variable "api_new_profile_modules" {
  description = "The modules a new profile starts with, API_NEW_PROFILE_MODULES of the service and of the jobs of the check: the IDs connected to it as it is made, each that suits its learner. Empty, the variable is not set and a new profile has no module connected. An ID the catalog's list leaves out, or the pinned index of the release does not hold, stops api check before the migrations."
  type        = list(string)
  default     = []
  nullable    = false

  validation {
    condition     = length(distinct(var.api_new_profile_modules)) == length(var.api_new_profile_modules) && (length(var.api_catalog_modules) == 0 || length(setsubtract(var.api_new_profile_modules, var.api_catalog_modules)) == 0) && alltrue([for id in var.api_new_profile_modules : can(regex("^[a-z][a-z0-9]*(-[a-z0-9]+)*/[a-z][a-z0-9]*(-[a-z0-9]+)*$", id)) && length(id) <= 128])
    error_message = "api_new_profile_modules lists module IDs, each a module ID of spec's format that api_catalog_modules names too when it names any, none twice."
  }
}

variable "api_anthropic_key_version" {
  description = "The version of the secret api-anthropic-key, the platform's key of Anthropic, that api's service mounts as a file, its path in API_ANTHROPIC_KEY_FILE: an exact version, which the operator adds before the merge that names it. Unset, the service has no key, and platform AI has no route to a provider. The key itself never enters this repository."
  type        = string
  default     = null

  validation {
    condition     = var.api_anthropic_key_version == null || can(regex("^[1-9][0-9]*$", var.api_anthropic_key_version))
    error_message = "api_anthropic_key_version is the number of a version of the secret, such as \"1\", never latest: the revision pins the key it runs with."
  }
}

# The operator's bucket. bootstrap.sh makes it and holds all its access, with the operator's
# rights; the configuration neither makes it nor grants anything in it.

variable "operator_bucket" {
  description = "The operator's bucket of Cloud Storage: the files of the samples page, their forms and the organizers' records and reports. bootstrap.sh reads it from the same file of values and makes it in the region; the configuration does not use it, and takes it here so that a plan reads the file without a warning and checks the name's form. The platform's is novatrail-operator. Bucket names are global."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9_.-]{1,61}[a-z0-9]$", var.operator_bucket))
    error_message = "operator_bucket is the name of a bucket: 3 to 63 lowercase letters, digits, dots, hyphens and underscores, starting and ending with a letter or a digit."
  }
}

# Who may deploy: the jobs of one GitHub environment of infra's repository.

variable "workload_identity_pool_id" {
  description = "The federated pool the repository's tokens are exchanged in. It exists before this configuration is ever applied, since the apply itself signs in through it, so it is named here rather than made: bootstrap.sh makes it under this id, which it reads from the same file of values."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]{4,32}$", var.workload_identity_pool_id))
    error_message = "workload_identity_pool_id is 4 to 32 lowercase letters, digits and hyphens."
  }

  validation {
    condition     = var.workload_identity_pool_id != "github-eval"
    error_message = "workload_identity_pool_id is not github-eval: that is the pool of eval, which bootstrap.sh makes beside this one."
  }
}

variable "github_oidc_subject_prefix" {
  description = "How GitHub begins the subject of the repository's tokens: the owner and the repository, each with its numeric id, as `gh api repos/OWNER/NAME/actions/oidc/customization/sub --jq .sub_claim_prefix` prints it. A job's subject goes on to name its environment, so an identity bound to one subject is lent to the jobs of one environment alone. bootstrap.sh reads it from the same file of values, and its pool admits the tokens of these two numbers alone."
  type        = string

  validation {
    condition     = can(regex("^repo:[^/@:]+@[0-9]+/[^/@:]+@[0-9]+$", var.github_oidc_subject_prefix))
    error_message = "github_oidc_subject_prefix is repo:OWNER@OWNER_ID/NAME@REPOSITORY_ID."
  }
}

variable "deploy_environment" {
  description = "The GitHub environment whose jobs may borrow the deployment's identity: only main may run in it."
  type        = string
  default     = "production"
  nullable    = false

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]{1,255}$", var.deploy_environment))
    error_message = "deploy_environment is the name of a GitHub environment: letters, digits, dots, hyphens and underscores."
  }

  # production-config is the environment whose jobs borrow the identity this configuration is applied
  # as, which bootstrap.sh lends to them alone.
  validation {
    condition     = lower(var.deploy_environment) != "production-config"
    error_message = "deploy_environment is not production-config, in any case of letters: that environment's jobs apply this configuration, and no other identity is lent to them."
  }
}

variable "hosting_environment" {
  description = "The GitHub environment whose jobs may borrow the identity that publishes app's build on Hosting: only main may run in it, and none of api's deployment does."
  type        = string
  default     = "production-hosting"
  nullable    = false

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]{1,255}$", var.hosting_environment))
    error_message = "hosting_environment is the name of a GitHub environment: letters, digits, dots, hyphens and underscores."
  }

  validation {
    condition     = lower(var.hosting_environment) != lower(var.deploy_environment)
    error_message = "hosting_environment is not deploy_environment, in any case of letters, as GitHub compares the names: the publisher of app's build and api's deployment are lent to the jobs of different environments."
  }

  validation {
    condition     = lower(var.hosting_environment) != "production-config"
    error_message = "hosting_environment is not production-config, in any case of letters: that environment's jobs apply this configuration, and no other identity is lent to them."
  }
}

variable "eval_github_subject_prefixes" {
  description = "The repositories whose jobs of the GitHub environment eval read the platform's keys for eval, each as GitHub begins the subject of its tokens, repo:OWNER@OWNER_ID/NAME@REPOSITORY_ID: for the platform, modules and tutor. bootstrap.sh reads the same list, on one line, for the condition of the pool github-eval it makes, which names one owner: a change of the list is a run of bootstrap.sh again before the merge, as a change of the script is. Empty, there is no eval: no secret, and the pool, if made, admits nobody."
  type        = list(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for prefix in var.eval_github_subject_prefixes : can(regex("^repo:[^/@:]+@[0-9]+/[^/@:]+@[0-9]+$", prefix))])
    error_message = "Each of eval_github_subject_prefixes is repo:OWNER@OWNER_ID/NAME@REPOSITORY_ID."
  }

  validation {
    condition     = length(distinct([for prefix in var.eval_github_subject_prefixes : try(regex("^repo:[^/@:]+@([0-9]+)/", prefix)[0], prefix)])) <= 1
    error_message = "eval_github_subject_prefixes are of one owner: the condition of the pool github-eval names one."
  }

  validation {
    condition     = length(distinct(var.eval_github_subject_prefixes)) == length(var.eval_github_subject_prefixes)
    error_message = "eval_github_subject_prefixes names each repository once."
  }
}

variable "eval_providers" {
  description = "The AI providers eval has a key of, each by its code in spec's admission table: a secret eval-key-<code> each. A new provider of eval is a new code here."
  type        = list(string)
  default     = ["anthropic", "openai"]
  nullable    = false

  validation {
    condition     = alltrue([for code in var.eval_providers : can(regex("^[a-z][a-z0-9]*$", code))]) && length(distinct(var.eval_providers)) == length(var.eval_providers)
    error_message = "eval_providers are codes of the admission table, lowercase letters and digits, each once."
  }
}
