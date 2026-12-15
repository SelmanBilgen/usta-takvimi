# UstaTakvimi — short version

UstaTakvimi helps construction and renovation teams coordinate customer requests and workers. Customers choose a trade, check a calendar showing daily availability, and submit a job request—with or without an account. An administrator reviews requests, manages workers and trades, and assigns workers to specific dates. Workers can see their assigned jobs and report progress; customers can follow those reports and leave a review.

The app is built as a **Next.js web app**, an **Express API**, and a **MySQL database**, organized as one codebase with separate feature areas. This keeps it relatively straightforward to run and maintain at an early stage. Its main tradeoffs are that scheduling is based on whole days, some business logic is concentrated in large route files, and the project would benefit from stronger automated testing and clearer production security practices.

# Longer version

## What the app does

UstaTakvimi connects customer demand for construction and renovation work with a team of workers. The typical flow is:

1. A customer chooses a trade, such as painting, plumbing, or electrical work.
2. They select dates from a calendar that labels days **available**, **limited**, or **full**.
3. They submit the date range, estimated number of workers, job details, and contact information. They can submit as a guest or create an account.
4. An administrator reviews the request and assigns active, suitably qualified workers—either for the full date range or on a date-by-date basis.
5. Workers view their assignments and record progress and a work note for each assigned workday.
6. Customers with accounts can see their request status and workers’ notes, then submit one rating and review for a request. Administrators can review requests, work notes, and customer feedback.

## System design, in plain language

- **Web app:** Next.js and React provide the customer, administrator, and worker screens. FullCalendar is used for availability and scheduling calendars, and Tailwind CSS is used for styling.
- **API:** An Express server receives requests from the web app, checks input, applies business rules, and reads or changes data. The API code is grouped into feature areas such as requests, assignments, availability, accounts, workers, and administration.
- **Database:** MySQL is the durable source of truth. It stores customers, accounts, trades, workers, requests, daily assignments, work updates, reviews, and site-image references.
- **Shared code:** The `packages/shared` workspace contains common status values and API contract types.
- **Conflict prevention:** An assignment is stored for a particular worker and date. A database uniqueness rule prevents the same worker from being assigned to two jobs on the same day, even if administrators submit changes at the same time.
- **Development fallback:** When MySQL is unavailable outside production, the API can use built-in sample data and in-memory changes. That makes local demos easier, but those fallback changes are not durable. Production configuration requires database and security settings instead.
- **Installable experience:** The web app includes a PWA manifest and a service worker. It caches selected web assets and can fall back to a cached page in some offline situations, but API-driven features still need the server.

For the overall structure, see the `README.md`, `architecture.md`, and `schema.sql`.

## Features by user

**Customers**
- Browse trades and view daily availability without seeing worker identities in the public calendar.
- Submit requests as a guest or with an account.
- View their requests and work reports when signed in.
- Leave a rating and comment after a worker has added a work note.

**Administrators**
- Review requests and assign workers, including choosing workers separately for different dates.
- View a calendar of assignments and filter the schedule by trade or worker.
- Add and edit workers and trades, including profiles and images.
- Set up worker login accounts.
- Edit or delete requests.
- View work reports and customer reviews.

**Workers**
- Sign in to see their assigned workdays and job details.
- Record whether work is in progress or complete, and provide a work description.
- Have request completion updated when all assigned workdays are marked complete.

## Advantages

- **One codebase and a small number of major components:** The web app, API, and shared types are managed together, which is generally easier to operate than starting with many separate services.
- **Clear workflow for three roles:** Customer requests, administrative scheduling, and worker reporting each have a dedicated interface.
- **Important scheduling conflicts are blocked by the database:** This is more reliable than relying on a calendar screen alone.
- **Public availability is privacy-conscious:** Customers see capacity, not worker names or IDs.
- **Input validation and shared status definitions are already present:** These help catch malformed requests and reduce mismatches between the API and web app.
- **Guest requests reduce friction:** A customer can submit a request without creating an account first.

## Disadvantages and limitations

- **Scheduling is day-based:** The current model treats a worker as booked for a whole date. It does not represent hours, shifts, travel time, or partial-day availability.
- **Availability is a basic capacity estimate:** It communicates whether staffing looks open, limited, or full, but it is not a full scheduling or demand-forecasting system.
- **One trade per worker:** The database currently associates each worker with one expertise. Workers with multiple skills would need a richer model.
- **Some API areas are harder to change safely:** The architecture document describes a layered design, but parts of the current API put routing, database access, and business rules together in large files.
- **The local fallback is temporary:** In-memory demo data disappears when the API restarts and should not be mistaken for a persistent database.
- **Testing and operational guidance could be stronger:** The package scripts do not declare a test command, and the README’s endpoint list is labeled “Initial” even though the app has additional customer, worker, and administration features.
- **Authentication needs ongoing care:** Browser tokens are stored in local storage, which can expose them if a page has a cross-site scripting flaw. Production secret configuration is required, but defaults used for local development should be clearly kept out of real deployments.
- **Deleting requests can remove history:** For operational systems, cancellation or archiving is often more useful than permanently deleting a request and its related records.

## Suggestions, in practical order

1. **Add a small set of critical automated tests first.** Focus on double-booking prevention, inactive or wrong-trade workers, request status changes, customer data ownership, and completion when all work reports are done.
2. **Make the documentation match the running app.** Keep the API list and architecture notes current so a maintainer can quickly understand what is implemented.
3. **Split the largest API route files by feature.** Move business rules and database operations into service and repository functions, following the simpler patterns already used elsewhere. This will make fixes easier to isolate.
4. **Keep fallback data visibly development-only.** Document that it is temporary and ensure users cannot mistake it for durable storage.
5. **Strengthen production authentication and request protection.** Keep secrets mandatory, avoid development credential defaults in deployed environments, consider secure HttpOnly cookies, and add appropriate login and request rate limits.
6. **Prefer cancellation or archiving over deleting operational records.** This helps preserve a useful history for support and reporting.
7. **Only add more scheduling complexity when the business needs it.** If jobs require hourly or shift-based assignments, extend the data model deliberately rather than trying to fit those rules into a daily calendar.

In short, the app is a practical starting point for **request intake and manual workforce scheduling**. Its core design is understandable; the most valuable next steps are improving tests, documentation, and separation of API responsibilities before adding more features.