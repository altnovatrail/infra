# How to answer a request about somebody's data

This is the operator's written procedure for a letter in which a person asks to see, correct, copy, delete or stop the use of their data or their child's. It says how to make sure who is asking, what to do, by when, in what words, and what to write down. A leak of data is another procedure, [BREACH.md](BREACH.md). Why this one is built so is in [docs/decisions.md](docs/decisions.md); a fact about a law cites its record, `sources 9.2` in [docs/sources.md](docs/sources.md).

It is written for the operator of `novatrail`, ALT EdTech LLC, and does what the privacy policy promises. If you run a copy ([SELF-HOSTING.md](SELF-HOSTING.md)), your own policy and laws decide the deadlines and the words. The steps in the app, the database and the bucket are the same.

> **Status, 2026-12-22.** Nobody has gone through it with a real request.

## 1. The deadlines

Count from the day the letter arrived, not from the day you read it. **Open the operator's mailbox at least once a week, its Spam folder too.**

| What | The operator's deadline | What the law allows |
|---|---|---|
| a first word that the letter arrived | 7 days | none is set |
| the answer | **28 days**, for everyone: the shortest month | the US: 45 days (sources 9.5); the EU, the EEA and the United Kingdom: one month (sources 9.2) |
| more time, when the answer is truly hard | tell them within the same 28 days that you need it, and why | the US: 45 days more; the EU: two months more |
| a refusal | the same 28 days, with the reason and how to appeal | the same as for the answer |
| the answer to an appeal | **60 days** after the appeal, in writing, with reasons | the US: 60 days |
| a volunteer's or a parent's withdrawal of samples | 30 days: the samples are erased | the forms and notices of the samples page promise it |

**Free of charge.** The law makes one request in 12 months free. The policy goes further: later ones are free too, unless they are plainly unfounded or excessive. To refuse for that reason you must be able to show it (sources 9.2, 9.5). Never ask for money.

## 2. When a letter comes

1. **Is it a request?** Yes, if a person wants something done with data about them or their child, or wants to know about it. It needs no special words, no form and no mention of a law. If you doubt it, treat it as one.
2. **Put two dates into your calendar**: day 7 and day 28 after the letter arrived. Leave the letter in the inbox until it is answered: the inbox is the list of open requests.
3. **Find out who asks**, by the next section.
4. **Send the first word**, letter A below.
5. **Do what is asked**, by [the table](#4-what-they-ask-and-what-you-do), and answer with letter B, or C or D when it applies.
6. **Write the log** the day you send the answer, by [its section](#7-the-log).

Letters are kept a year after the last one in the conversation, as the policy says. Then delete the conversation.

**This is not such a request:**

- a letter from the police, a court or an authority. Give nobody's data in answer to it. Keep it, write down when it came and who sent it, and find out which law it rests on before you answer;
- a letter that says a task of a module is wrong: its key, its words or what it shows. It is a report of a task, whoever writes it. Check the task, and stop it by [SELF-HOSTING.md](SELF-HOSTING.md#14-a-task-that-is-wrong) if they are right. If they also ask to change what the task did to the learner's progress, that part is a request;
- a report that a child is in danger. The privacy policy says what the operator does, "When the law requires it", and it does not wait for these deadlines.

## 3. Who is asking

The platform knows a person by one thing: the email address of the Google account they sign in with. So that address is the proof. Ask for no passport, no other document, no child's name and no date of birth.

1. Look the address up in the Firebase console, Authentication → Users. The user's UID is what the database `api` knows them by.
2. **Answer only to the address of that user, and in a new letter you address yourself.** The "From" line of a letter can be forged, and an answer to the true address cannot reach the forger.
3. Before you delete or change anything yourself, ask for a "yes" from that address, letter A, and wait for it.

| Who writes | What to do |
|---|---|
| the owner of an account, from the address they sign in with | everything below, for their own profile and for each child's in the account. The owner said when they gave the consent that they are the child's parent or guardian: no other proof is asked |
| a person who has a user in Firebase but no account, since they never gave a code: the first query of [the deletion](#5-deleting-an-account-yourself) shows no row | the platform holds the email, the name and the picture of their Google account and nothing else: say so. To delete them, delete the user in the Firebase console — here it is safe, as there is no account —, or let the daily job do it 30 days after their last sign-in |
| a person from an address with no user | say that you cannot connect the letter with an account, and ask them to write from the address they sign in with, letter C. **Do not say whether some other address has an account** |
| another parent of the child, a grandparent, a school | the same: only the account's owner can be authenticated. Advise them to speak with the owner. Do not say whether the child has a profile |
| a teenager who gave their own consent | they write from the address of the account: their profile has no button for a copy or a withdrawal, and only where the app asks for their consent do they answer no, which deletes the profile. The adult of the account exports and deletes that profile in Settings, so ask the adult to do it; if the adult does nothing, nobody can yet do it for one profile alone (spec, Д397) |
| an adult who gave samples, or the parent of a child who did | they name the writer code, or their name and the date of the form. The organizer finds the form in the operator's bucket and answers to the address they had arranged the session with |

If you cannot make sure who asks, you need not do what is asked, but you must say so and say what is missing (sources 9.2, 9.5).

## 4. What they ask, and what you do

The app does most of this in one step, in the section for adults, and it is the safest way: it checks the person by a fresh sign-in, and you never touch their data. So the usual answer is where to tap. When they say that it does not work, help them, and write a task for `app` if it is broken.

| They ask | What you do |
|---|---|
| **what you hold**, or to see it | tell them where: the section for adults shows the progress, the map and the portrait's letter, and the export holds the rest. Name the kinds of data by the policy's "What we collect and why". A parent may always ask for this about their child, and may look at it (sources 9.5) |
| **a copy** | the export in the app: a ZIP of open formats, one profile or the whole account. Never send data by email yourself |
| **to correct** something | the pseudonym, the grade, the age and the country are in the profile's settings, or are given again there. What the learner model thinks of a skill changes with new tasks, and an adult can correct the level of a module. A record of an attempt is what happened: it is not rewritten, and if they insist, refuse with letter D. But if the task was wrong, they are right: stop it for its wrong key by [SELF-HOSTING.md](SELF-HOSTING.md#14-a-task-that-is-wrong). The record stays, marked as not counting, and what the learner model thinks is worked out again without it, for every learner |
| **to delete** a profile or the account | "Delete" in the app, after signing in again. If they cannot sign in, [do it yourself](#5-deleting-an-account-yourself) |
| **to stop the use** of the data, but keep them | "Deactivate" in the app: nobody learns in it, and nothing goes to an AI provider. After 12 months it is deleted, unless they return it |
| to take back a **parent's consent**, or that you collect no more from the child | "Withdraw the consent" in the app: the child's profile is deleted. A child cannot learn here without it, and you may say so |
| to take back the consent to **keep works on the server** | there is no switch: works in modules are kept as long as the profile is. Taking the consent back is withdrawing it whole, and the works go with the profile |
| not to be in **advertising**, not to be **sold**, or a list of **buyers** | say that there is none: no advertising, no sale, no buyers |
| not to be **judged by a program**, or to question its decision | say that a program checks the answers and picks the next task, that the reason for a choice is shown in the app, and that nothing it does has a legal effect or one like it |
| what an **AI provider** has | say what the policy says under "Where AI comes in": it gets no name, no pseudonym and no ID, so neither you nor the provider can find one person's works there; it deletes them by itself |
| to delete the **letters** they wrote | delete the conversation from the mailbox and its Trash once the request is answered. The log stays: it does not name them |
| to erase **samples** | the withdrawal in [SELF-HOSTING.md](SELF-HOSTING.md#13-upload-links-to-the-operators-bucket), and the reports that name the samples. A sample already published in a module leaves its next version; the versions published before stay, as the volunteer's notice says |

Say honestly what stays after a deletion: the record of a child's consent without anything that names the child, for 5 years; a report of a problem without the IDs of the account and the profile, for a year after its review, a report of a task that has since been stopped or removed too; the copies for recovery, for a day; and at Google's sign-in service the email address, the name and the picture, in its live and backup systems, for up to 180 days. The policy's "How long we keep it" has the list.

**Never send a history of writing in a letter**, even to its author. Connecticut's law forbids to disclose biometric data in such an answer and asks to say, precisely, that they are collected (sources 9.5). The measurement's notice treats the history of writing as such data. So write: "We hold the history of how your samples were written: the points of the strokes with their time and pressure."

## 5. Deleting an account yourself

Only when all three are true: the owner cannot delete it in the app, they wrote from the address they sign in with, and they answered "yes" to letter A from it. A deleted account does not come back. A single profile is not deleted this way: help the owner to sign in.

1. In the Firebase console, Authentication → Users, find the address and copy the User UID.
2. In the SQL Editor of the Neon project, on the database `api`, look first. It must show one row; no row means that there is no account, and [who is asking](#3-who-is-asking) says what to do then:

   ```sql
   SELECT a.last_request_on, a.deleting_at, count(p.id) AS profiles
   FROM accounts a LEFT JOIN profiles p ON p.account_id = a.id
   WHERE a.auth_uid = '<User UID>'
   GROUP BY a.id;
   ```

3. Mark the account. From this moment nobody can use it:

   ```sql
   UPDATE accounts SET deleting_at = now()
   WHERE auth_uid = '<User UID>' AND deleting_at IS NULL;
   ```

   It must say that one row changed. **Do not delete the row by hand, and do not delete the user in the Firebase console**: the daily job does it all in its order. It writes the record of a child's consent that the law wants kept, removes the rights and the sign-in user, and deletes the data and the account.
4. The job `sweep` runs every day at 09:00 UTC. After it, the first query must show no row, and the address must be gone from the Firebase console. If they are still there, look at the log of the job's last run, and run it again: `gcloud run jobs execute api-sweep --region=us-east4 --project=novatrail --wait`.
5. Then answer with letter B. The copies for recovery are gone a day later.

This way is read from the code of [`api` v0.1.106](https://github.com/altnovatrail/api/blob/v0.1.106/internal/deletion/deletion.go), where the job finishes each account that is marked. Nobody has gone through it by hand yet.

## 6. A refusal and an appeal

**You may refuse** only when: you cannot make sure who asks; what they ask is already so, or the platform does not do it; the law wants the data kept, as the record of a consent; they ask to rewrite what really happened; or the requests are plainly unfounded or excessive, and you can show it. Refuse the part that cannot be done, and do the rest. Always give the reason and the way to appeal: letter D.

**An appeal** is any letter that says they do not agree. It is free and needs no form.

1. Put day 60 after it arrived into your calendar.
2. Read the first request again from the beginning, as if somebody else had refused it. There is one person here, so nobody else will.
3. Were you wrong? Do what they asked, and say so. Were you right? Explain it better than the first time.
4. Answer in writing with letter E. If the answer is still no, it must name the Attorney General.
5. Write a log of the appeal.

For a person in the EU, the EEA or the United Kingdom, a refusal names a data protection authority and the courts at once (sources 9.2), and the letter below has the line for it. The platform does not accept learners from there yet.

## 7. The log

One small text file for each request, in the operator's closed bucket. It proves that you answered, and when.

**It holds no name, no email address, no User UID, no pseudonym and nothing about the child.** The name of the file holds none either, since the organizers of the samples see the names of all the files in the bucket. The letters have the rest, and you find them by the date.

Write it once, when the answer is sent. Until then the letter waits in the inbox. In Cloud Shell, as the project's owner:

```bash
cat > request.txt << 'LOG'
request: 2027-03-02-1
came: 2027-03-02
from: owner                 (owner, teenager, volunteer, parent of a child who gave samples, not made sure)
asked: delete, copy         (see, copy, correct, delete, stop, withdraw, samples, other)
where: United States        (only if the letter says so, else: not said)
made sure by: sign-in address, confirmed 2027-03-04
first word: 2027-03-03
more time: no               (or the day you told them, and the reason)
answered: 2027-03-06
result: done                (done, done in part, refused, not made sure)
reason of a refusal: none
appeal: how to appeal was told: not needed
LOG
gcloud storage cp request.txt gs://novatrail-operator/requests/2027-03-02-1.txt
rm request.txt
```

The name is the day the letter came and a number: `-1`, `-2` for a second one that day. An appeal gets a file of its own, `2027-03-02-1-appeal.txt`, with the days it came and was answered, the result and the reasons.

**It is kept for a year.** The bucket erases each file of `requests/` 365 days after it was put there. Never rewrite or move a file: that starts its year again. The rule stands on the bucket once `tofu/bootstrap.sh` has run with it; until then nothing erases the files.

**Reading it back.** The project's owner can write these files, list their names and erase them, but not read them. To read them, for an authority or for yourself, give yourself the right, and take it back after:

```bash
gcloud storage buckets add-iam-policy-binding gs://novatrail-operator \
  --member=user:<your address> --role=roles/storage.objectViewer \
  --condition='title=requests,expression=resource.name.startsWith("projects/_/buckets/novatrail-operator/objects/requests/")'
gcloud storage cat 'gs://novatrail-operator/requests/*'
gcloud storage buckets remove-iam-policy-binding gs://novatrail-operator \
  --member=user:<your address> --role=roles/storage.objectViewer --all
```

## 8. The letters

Write from the operator's mailbox, to the sign-in address. Name nothing of the child, not even the pseudonym. Answer in the language they wrote in.

**A. The first word**

> Hello,
>
> We received your request on [date], and we will answer it by [date, 28 days after].
>
> [If you will delete or change something yourself:] To make sure that it is you who asks, please reply "yes" to this letter from this address. We will then [delete your account with all its profiles; this cannot be undone].
>
> [If the app does it:] You can do this yourself right now, in the app: [the section for adults → …]. If it does not work, tell us, and we will help.
>
> [Name], ALT EdTech LLC, NovaTrail

**B. Done**

> Hello,
>
> You asked us on [date] to [what]. We did it on [date].
>
> [After a deletion:] What stays: [the record that a consent was given and ended, with nothing that names you or the child, for 5 years; a report of a problem, without your account, for a year after its review]. The copies for recovery are erased within a day. Google, whose sign-in we use, may keep the email address, the name and the picture of your sign-in in its systems for up to 180 days.
>
> If you do not agree with this answer, write to us at this address that you appeal, and we will answer within 60 days.
>
> [Name], ALT EdTech LLC, NovaTrail

**C. We cannot tell who you are, or we need more time**

> Hello,
>
> [Who you are:] We cannot connect your letter of [date] with an account. We know a person only by the email address they sign in with. Please write to us from that address. We need nothing else, and please send no documents.
>
> [More time:] You asked us on [date] to [what]. We need more time, because [reason]. We will answer by [date: in the United States at most 90 days after the request came, in the European Union at most three months].
>
> [Name], ALT EdTech LLC, NovaTrail

**D. A refusal**

> Hello,
>
> You asked us on [date] to [what]. We cannot do this, because [the reason, in plain words]. [What we did do: ….]
>
> You can appeal: write to us at this address that you appeal, and why if you wish. We will answer in writing within 60 days.
>
> [For a person in the EU, the EEA or the United Kingdom:] You can also complain to the data protection authority of the country where you live or work, and go to court.
>
> [Name], ALT EdTech LLC, NovaTrail

**E. The answer to an appeal**

> Hello,
>
> On [date] you appealed our answer of [date]. We looked at your request again from the beginning.
>
> [We were wrong, and we have now done what you asked: …. / Our answer stays the same. The reasons: ….]
>
> [If the answer is still no:] You can complain to the Attorney General of Connecticut by the form at www.dir.ct.gov/ag/complaint, with "Consumer Data Privacy" as the subject, or to the attorney general of your own state.
>
> [Name], ALT EdTech LLC, NovaTrail

## 9. What is not verified

- The period the United Kingdom's law sets for an answer was not read (sources 9.2). The 28 days here are meant to be inside it.
- These deadlines are Connecticut's and the GDPR's, and everyone gets them. No lawyer has read this procedure.
