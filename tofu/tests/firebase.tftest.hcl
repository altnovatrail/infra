# Firebase, the Hosting site of app's build and the identity that publishes it, checked against
# mock providers: no credential, no call to Google.

mock_provider "google" {
  mock_data "google_project" {
    defaults = {
      number = "123456789012"
    }
  }

  # The provider checks the form of a service account's name where another resource names it.
  mock_resource "google_service_account" {
    defaults = {
      name  = "projects/novatrail-test-0/serviceAccounts/mock-account@novatrail-test-0.iam.gserviceaccount.com"
      email = "mock-account@novatrail-test-0.iam.gserviceaccount.com"
    }
  }
}

mock_provider "google-beta" {
  # The web app's configuration, as Firebase gives it.
  mock_data "google_firebase_web_app_config" {
    defaults = {
      api_key     = "synthetic-browser-key"
      auth_domain = "novatrail-test-0.firebaseapp.com"
    }
  }
}

# The variables every run starts from are in tests/terraform.tfvars.

# Firebase in the project, and its default Hosting site under the project's id, which makes app's
# address <project>.web.app, and the widgets' site beside it, <project>-widgets.web.app, made after
# it; the configuration deletes neither.
run "the_site_is_the_projects_and_kept" {
  command = plan

  assert {
    condition     = google_firebase_hosting_site.app.site_id == "novatrail-test-0" && output.hosting_site == "novatrail-test-0"
    error_message = "The site is named after the project, so app's address is novatrail-test-0.web.app."
  }

  assert {
    condition     = google_firebase_hosting_site.app.deletion_policy == "PREVENT"
    error_message = "The configuration never deletes the site app's address is."
  }

  assert {
    condition     = google_firebase_project.this.project == "novatrail-test-0"
    error_message = "Firebase is given to the platform's project."
  }

  assert {
    condition     = google_firebase_hosting_site.widgets.site_id == "novatrail-test-0-widgets" && output.widgets_site == "novatrail-test-0-widgets"
    error_message = "The widgets' site is the project's id and -widgets, so the widgets' domain is novatrail-test-0-widgets.web.app."
  }

  assert {
    condition     = google_firebase_hosting_site.widgets.deletion_policy == "PREVENT"
    error_message = "The configuration never deletes the widgets' site, whose address every build of the platform frames its widgets from."
  }
}

# The widgets' site's address is the output a deployment names in /deployment.json: applied against
# the mocks, the address is the site's default_url, whatever the provider gives.
run "the_widgets_url_is_the_widgets_sites_address" {
  command = apply

  override_resource {
    target = google_firebase_hosting_site.widgets
    values = {
      default_url = "https://novatrail-test-0-widgets.web.app"
    }
  }

  assert {
    condition     = output.widgets_url == "https://novatrail-test-0-widgets.web.app"
    error_message = "widgets_url is the widgets' site's address."
  }
}

# The publisher of app's build: lent to the jobs of production-hosting alone, holding Hosting's
# rights less the making and deleting of sites — bootstrap.sh's role hostingPublisher, whose
# permissions its test holds — and nothing else: nothing of api's, of sign-in or of API keys.
# With api's service made too, and the publisher given an address of its own, so that a grant to it
# among api's would show.
run "the_publisher_holds_hosting_alone" {
  command = plan

  variables {
    api_serving = true
    api_image   = "us-east4-docker.pkg.dev/novatrail-test-0/images/api@sha256:1111111111111111111111111111111111111111111111111111111111111111"
  }

  override_resource {
    target = google_service_account.hosting
    values = {
      name  = "projects/novatrail-test-0/serviceAccounts/hosting-publish@novatrail-test-0.iam.gserviceaccount.com"
      email = "hosting-publish@novatrail-test-0.iam.gserviceaccount.com"
    }
  }

  assert {
    condition     = google_service_account.hosting.account_id == "hosting-publish"
    error_message = "The publisher is hosting-publish."
  }

  assert {
    condition     = google_service_account_iam_member.hosting_from_github.role == "roles/iam.workloadIdentityUser" && google_service_account_iam_member.hosting_from_github.member == "principal://iam.googleapis.com/projects/123456789012/locations/global/workloadIdentityPools/infra-github/subject/repo:example@1000/infra@2000:environment:production-hosting"
    error_message = "Only the jobs of the environment production-hosting may borrow the publisher's identity."
  }

  assert {
    condition     = toset([for g in google_project_iam_member.grants : g.role if g.member == "serviceAccount:hosting-publish@novatrail-test-0.iam.gserviceaccount.com"]) == toset(["projects/novatrail-test-0/roles/hostingPublisher"])
    error_message = "On the project the publisher holds bootstrap.sh's role hostingPublisher, and no other role."
  }

  assert {
    condition = !contains(flatten([
      [for m in google_cloud_run_v2_service_iam_member.deployer : m.member],
      [for m in google_cloud_run_v2_service_iam_member.public : m.member],
      [for m in values(google_cloud_run_v2_job_iam_member.deployer) : m.member],
      [google_artifact_registry_repository_iam_member.deployer.member],
      [google_secret_manager_secret_iam_member.deployer_adds_facts.member],
      [google_secret_manager_secret_iam_member.api_reads_facts.member],
      [for m in values(google_secret_manager_secret_iam_member.api_reads_job_secrets) : m.member],
      [google_service_account_iam_member.deployer_runs_as_api.member],
    ]), "serviceAccount:hosting-publish@novatrail-test-0.iam.gserviceaccount.com")
    error_message = "The publisher holds no grant on api's service, jobs, registry, secrets or identity."
  }

  assert {
    condition     = google_service_account_iam_member.hosting_from_github.member != google_service_account_iam_member.deployer_from_github.member
    error_message = "The publisher and api's deployment are borrowed from different environments."
  }
}

run "a_hosting_environment_not_of_githubs_form_is_refused" {
  command = plan

  variables {
    hosting_environment = "production hosting"
  }

  expect_failures = [var.hosting_environment]
}

run "the_publisher_and_the_deployment_in_one_environment_are_refused" {
  command = plan

  variables {
    hosting_environment = "production"
  }

  expect_failures = [var.hosting_environment]
}

run "one_environment_in_another_case_is_refused" {
  command = plan

  variables {
    hosting_environment = "Production"
  }

  expect_failures = [var.hosting_environment]
}

# The web app app signs in as, kept, and the signIn block of /deployment.json out of it.
# Applied against the mocks: the web app's configuration is read once the web app is there, after
# a plan.
run "the_web_app_is_kept_and_gives_the_sign_in_block" {
  command = apply

  override_resource {
    target = google_firebase_web_app.app
    values = {
      app_id = "1:123456789012:web:0a1b2c3d"
    }
  }

  assert {
    condition     = google_firebase_web_app.app.deletion_policy == "PREVENT" && google_firebase_web_app.app.project == "novatrail-test-0"
    error_message = "The web app is the platform project's, and the configuration never deletes it."
  }

  assert {
    condition = output.app_sign_in == {
      service    = "firebase"
      apiKey     = "synthetic-browser-key"
      authDomain = "novatrail-test-0.firebaseapp.com"
      projectId  = "novatrail-test-0"
      appId      = "1:123456789012:web:0a1b2c3d"
    }
    error_message = "app_sign_in is the signIn block of /deployment.json, as app names its fields."
  }
}
