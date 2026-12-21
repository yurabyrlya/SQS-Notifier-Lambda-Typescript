# Onboarding guide: sqs-notifier-lambda

**Who this is for:** someone who knows JavaScript but is new to TypeScript, AWS Lambda and SQS.
**Goal:** in about one hour, understand what this project does, how every file works, how
TypeScript is used, why two tests fail, and how to fix them.

> Tip: open each source file next to this guide while you read the matching section.

---

## Table of contents

1. [The big picture, in plain English](#1-the-big-picture-in-plain-english)
2. [Words you need to know](#2-words-you-need-to-know)
3. [Project layout](#3-project-layout)
4. [Diagrams](#4-diagrams)
5. [The life of one message (worked example)](#5-the-life-of-one-message-worked-example)
6. [Every file explained](#6-every-file-explained)
7. [TypeScript crash course using this project](#7-typescript-crash-course-using-this-project)
8. [Tooling: package.json, tsconfig, vitest](#8-tooling-packagejson-tsconfig-vitest)
9. [The tests explained](#9-the-tests-explained)
10. [Why two tests fail](#10-why-two-tests-fail)
11. [How to fix them, step by step](#11-how-to-fix-them-step-by-step)
12. [Other problems found](#12-other-problems-found)
13. [FAQ](#13-faq)
14. [One-hour plan and checklist](#14-one-hour-plan-and-checklist)

---

## 1. The big picture, in plain English

Think of it like a **post room in an office**:

- The **billing team** (billing service) writes notes such as "Alice's invoice was paid" and drops
  them into an **in-tray** (the SQS queue).
- Every so often, a **worker** (this Lambda) picks up a handful of notes from the tray (a *batch*).
- For each note, the worker:
  1. reads it,
  2. looks up the full product name in a **catalogue** (Atlassian Marketplace),
  3. hands a letter to the **mail service** (the notification API), which emails the customer.
- When finished, the worker tells the tray which notes **could not be delivered**, so they stay in
  the tray and get retried later. Everything else is thrown away as done.

That last part is the important bit: **the worker must be honest about which notes failed.**
Right now the code is not honest, and that is exactly why two tests fail (see section 10).

---

## 2. Words you need to know

| Word | Simple meaning |
|---|---|
| **AWS Lambda** | A function that AWS runs for you when something happens. No server to manage. You export a function called `handler`; AWS calls it. |
| **SQS (Simple Queue Service)** | A to-do list of messages in AWS. One system adds messages; another reads them. |
| **Message / Record** | One item in the queue. Here, its `body` is a JSON string describing one billing event. |
| **Batch** | AWS gives the Lambda several messages at once (for example 10) in `event.Records`. |
| **Retry** | If a message is not confirmed as done, SQS shows it again later so it can be tried again. |
| **Partial batch response** | The Lambda returns `{ batchItemFailures: [...] }` listing only the failed message IDs. SQS retries just those. Needs `ReportBatchItemFailures` turned on in AWS. |
| **Dead-letter queue (DLQ)** | Where messages go after failing too many times, so they can be inspected. (Configured in AWS, not in this code.) |
| **Webhook event** | A message one system sends another to say "something happened". |
| **REST API** | A web service you talk to with HTTP requests (`GET`, `POST`) and JSON. |
| **Interface** | A TypeScript description of "what methods/fields something must have". No code runs. |
| **Dependency injection** | Instead of a class creating its own helpers, you *pass them in*. Lets tests pass in fakes. |
| **Fake / mock** | A pretend version of a real thing (like the email API) used in tests, so tests are fast and don't hit the network. |
| **Type check** | TypeScript reading your code before it runs and complaining if types don't match. |

---

## 3. Project layout

```
SQS-Notifier-Lambda-Typescript/
├── package.json              # dependencies and the "npm test" script
├── tsconfig.json             # TypeScript compiler settings
├── .nvmrc                    # Node version (24)
├── README.md                 # short project description
├── src/
│   ├── index.ts              # Lambda entry point: wires real parts together
│   ├── NotificationHandler.ts# the main logic: loop over messages, send emails
│   ├── WebhookEvent.ts       # shape of one billing event (interface)
│   ├── applookup/
│   │   ├── AppCatalog.ts             # interface: "can give me an app name"
│   │   └── MarketplaceAppCatalog.ts  # real version: calls Atlassian Marketplace
│   └── notification/
│       ├── NotificationClient.ts     # interface: "can send an email"
│       └── HttpNotificationClient.ts # real version: POSTs to the notification API
└── test/
    ├── NotificationHandler.test.ts     # tests the main logic with fakes (2 failing)
    ├── HttpNotificationClient.test.ts  # tests the POST request with a mocked fetch
    └── MarketplaceAppCatalog.test.ts   # calls the REAL Marketplace website
```

**Pattern to notice:** each outside service has two files: an **interface** (what it can do) and
a **real class** (how it does it). The main handler only knows about the interfaces. This is
what makes it easy to test.

---

## 4. Diagrams

### 4.1 Architecture: who talks to whom

```mermaid
flowchart LR
    B[Billing service] -->|JSON event| Q[(SQS queue)]
    Q -->|batch of messages| I[index.ts<br/>handler]
    I --> H[NotificationHandler<br/>handleRequest]
    H -->|for each message| P[parse<br/>JSON.parse body]
    P --> PR[process]
    PR -->|appKey| C[MarketplaceAppCatalog]
    C -->|GET /rest/2/addons/:key| M[(Atlassian Marketplace)]
    M -->|app name| C
    PR -->|email + body| N[HttpNotificationClient]
    N -->|POST JSON + Bearer token| API[(Notification API)]
    API -->|sends| E[Customer email]
    H -->|list of FAILED message IDs| Q
```

### 4.2 Sequence: one batch, step by step

```mermaid
sequenceDiagram
    participant SQS
    participant Lambda as index.ts handler
    participant H as NotificationHandler
    participant Cat as MarketplaceAppCatalog
    participant API as HttpNotificationClient

    SQS->>Lambda: event { Records: [msg-1, msg-2, ...] }
    Lambda->>H: handleRequest(event, context)
    loop for each message
        H->>H: parse(message.body)
        H->>Cat: appName(appKey)
        Cat-->>H: "ScriptRunner for Jira"
        H->>API: send(email, body)
        API-->>H: 200 / 202 / 500...
    end
    H-->>Lambda: { batchItemFailures: [...] }
    Lambda-->>SQS: same response
    Note over SQS: deletes successful messages,<br/>retries the listed failures
```

### 4.3 Current behaviour vs correct behaviour when message 2 fails

```mermaid
flowchart TB
    subgraph NOW["❌ Current code"]
        A1[msg-1 ✅ sent] --> A2[msg-2 💥 throws]
        A2 --> A3[catch: log only]
        A3 --> A4[msg-3 never processed]
        A4 --> A5["return { batchItemFailures: [] }<br/>SQS thinks ALL succeeded<br/>msg-2 and msg-3 are LOST"]
    end
    subgraph FIXED["✅ After fix"]
        B1[msg-1 ✅ sent] --> B2[msg-2 💥 throws]
        B2 --> B3[catch: record msg-2]
        B3 --> B4[msg-3 ✅ sent]
        B4 --> B5["return { batchItemFailures: [msg-2] }<br/>SQS retries only msg-2"]
    end
```

---

## 5. The life of one message (worked example)

**1. The billing service puts this JSON on the queue** (as a string in the message body):

```json
{
  "eventId": "evt-1",
  "customerId": "cus-1",
  "customerEmail": "  Alice@Example.com ",
  "appKey": "com.onresolve.jira.groovy.groovyrunner",
  "messageContent": "Your invoice has been paid.",
  "occurredAt": "2026-12-01T09:30:00Z"
}
```

**2. AWS calls the Lambda** with something like:

```js
{ Records: [ { messageId: "msg-1", body: "{\"eventId\":\"evt-1\", ...}" , /* other AWS fields */ } ] }
```

**3. `parse`** turns the body string into an object with `JSON.parse`.

**4. `process`** does four things:

| Step | Code | Result |
|---|---|---|
| Clean the email | `customerEmail.trim().toLowerCase()` | `"alice@example.com"` |
| Format the time | `DATE_FORMAT.format(new Date(occurredAt)) + " UTC"` | e.g. `"Dec 1, 2026, 9:30 AM UTC"` |
| Look up app name | `catalog.appName(appKey)` | `"ScriptRunner for Jira"` |
| Build the body | template string | see below |

```
Dec 1, 2026, 9:30 AM UTC
ScriptRunner for Jira: Your invoice has been paid.
```

**5. `client.send(email, body)`** POSTs this JSON to the notification API:

```json
{ "email": "alice@example.com", "body": "Dec 1, 2026, 9:30 AM UTC\nScriptRunner for Jira: Your invoice has been paid." }
```

**6. The handler returns** `{ batchItemFailures: [] }` (nothing failed), and SQS deletes the message.

---

## 6. Every file explained

### 6.1 `src/index.ts`: the front door

```ts
import type { Context, SQSEvent } from 'aws-lambda';
import { MarketplaceAppCatalog } from './applookup/MarketplaceAppCatalog';
import { HttpNotificationClient } from './notification/HttpNotificationClient';
import { NotificationHandler } from './NotificationHandler';

const notificationHandler = new NotificationHandler(new HttpNotificationClient(), new MarketplaceAppCatalog());

export const handler = (event: SQSEvent, context: Context) => notificationHandler.handleRequest(event, context);
```

In plain English:

- **Lines 1–4:** bring in the pieces. `import type` brings in *types only* (they vanish when run).
- **Line 6:** build the handler **once**, giving it the *real* email client and the *real*
  catalogue. Because this runs outside the function, AWS reuses it across calls ("warm starts").
- **Line 8:** the function AWS calls. `(event: SQSEvent, context: Context)` just says what
  type each argument is. It passes everything to `handleRequest`.

Plain-JS version:

```js
const notificationHandler = new NotificationHandler(new HttpNotificationClient(), new MarketplaceAppCatalog());
export const handler = (event, context) => notificationHandler.handleRequest(event, context);
```

### 6.2 `src/WebhookEvent.ts`: the shape of one event

```ts
export interface WebhookEvent {
  eventId: string;        // unique id; the same event may arrive more than once
  customerId: string;
  customerEmail: string;
  appKey: string;         // Marketplace key, e.g. "com.onresolve.jira.groovy.groovyrunner"
  messageContent: string;
  occurredAt: string;     // ISO date string, e.g. "2026-12-01T09:30:00Z"
}
```

This is **only a description**. It says: "a WebhookEvent is an object with these six string
fields." It produces **zero JavaScript**. Its job is to let the editor autocomplete
`webhook.customerEmail` and to catch typos like `webhook.customerEmial` before you run anything.

### 6.3 `src/NotificationHandler.ts`: the brain

```ts
const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export class NotificationHandler {
  constructor(
    private readonly client: NotificationClient,
    private readonly catalog: AppCatalog,
  ) {}

  async handleRequest(event: SQSEvent, context: Context): Promise<SQSBatchResponse> {
    const failures: SQSBatchItemFailure[] = [];

    try {
      for (const message of event.Records) {
        const webhook = this.parse(message.body);
        await this.process(webhook);
      }
    } catch (e) {
      console.log('ERROR failed to process batch');
    }

    return { batchItemFailures: failures };
  }

  private parse(body: string): WebhookEvent {
    return JSON.parse(body) as WebhookEvent;
  }

  private async process(webhook: WebhookEvent): Promise<void> {
    const email = webhook.customerEmail.trim().toLowerCase();
    const when = `${DATE_FORMAT.format(new Date(webhook.occurredAt))} UTC`;
    const appName = await this.catalog.appName(webhook.appKey);
    const body = `${when}\n${appName}: ${webhook.messageContent}`;

    await this.client.send(email, body);
  }
}
```

Piece by piece:

- **`DATE_FORMAT`**: a reusable date formatter built into JavaScript. `undefined` means "use the
  default language of the machine".
- **The constructor**: `private readonly client: NotificationClient` is TypeScript shorthand. It
  means "take an argument called `client`, store it as `this.client`, nobody outside the class can
  read it (`private`), and it can never be replaced (`readonly`)". The body `{}` is empty because
  TypeScript writes the `this.client = client` for you.
- **Types are interfaces, not real classes.** The handler accepts *anything* that has a
  `send(email, body)` method and *anything* that has an `appName(key)` method. Real ones in
  production, fakes in tests.
- **`handleRequest`**:
  - `Promise<SQSBatchResponse>` means "this async function eventually returns an object shaped
    like `{ batchItemFailures: [...] }`".
  - `failures` is an empty list that is *supposed* to collect failed message IDs.
  - It loops over each message, parses it, processes it.
  - ⚠️ **Bug:** the `try` wraps the *whole loop*, and the `catch` never adds anything to
    `failures` (details in section 10).
  - `context` is accepted but not used. AWS always passes it, so it's kept for the signature.
- **`parse`**: `private` means only this class can call it. `as WebhookEvent` tells TypeScript
  "treat the result as a WebhookEvent". It does **not** check anything at runtime.
- **`process`**: cleans the email, formats the date, looks up the app name, builds the body and
  sends it. `Promise<void>` means "async, returns nothing useful".

### 6.4 `src/applookup/AppCatalog.ts` and `MarketplaceAppCatalog.ts`: app names

```ts
export interface AppCatalog {
  appName(appKey: string): Promise<string>;
}
```

"Anything that's an AppCatalog must have an `appName` method that takes a string and returns a
promise of a string."

```ts
const BASE_URL = 'https://marketplace.atlassian.com/rest/2/addons/';

export class MarketplaceAppCatalog implements AppCatalog {
  async appName(appKey: string): Promise<string> {
    const response = await fetch(BASE_URL + appKey);
    const app = (await response.json()) as { name: string };
    return app.name;
  }
}
```

- `implements AppCatalog` means "TypeScript, please check I really have an `appName` method with
  the right types". If you rename the method, compilation fails.
- It calls the public Marketplace API with the built-in `fetch`, reads the JSON, and returns `name`.
- `as { name: string }` is an inline type: "trust me, this JSON has a `name` string".
- ⚠️ It never checks `response.ok`, so an error page would give `undefined` as the name.

### 6.5 `src/notification/NotificationClient.ts` and `HttpNotificationClient.ts`: sending email

```ts
export interface NotificationClient {
  send(email: string, body: string): Promise<number>;   // returns HTTP status code
}
```

```ts
export class HttpNotificationClient implements NotificationClient {
  constructor(
    private readonly http: typeof fetch = fetch,
    private readonly url: URL = new URL(process.env.NOTIFICATION_API_URL!),
  ) {}

  async send(email: string, body: string): Promise<number> {
    const response = await this.http(this.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ybswltz...',      // ⚠️ hardcoded secret
      },
      body: JSON.stringify({ email, body }),
    });
    return response.status;
  }
}
```

- **Two constructor arguments with default values:**
  - `http: typeof fetch = fetch` means "an argument shaped exactly like `fetch`; if nobody passes
    one, use the real `fetch`". Tests pass a fake `fetch` here.
  - `url: URL = new URL(process.env.NOTIFICATION_API_URL!)` reads the API address from an
    environment variable. The `!` says "I promise this is not undefined".
- `send` POSTs `{ email, body }` as JSON and returns the HTTP status number (200, 202, 500...).
- ⚠️ It returns the status but **does not throw on errors**, so a 500 looks like success to the handler.
- ⚠️ The Bearer token is written directly in the code. That's a security problem (section 12).

---

## 7. TypeScript crash course using this project

TypeScript = **JavaScript + type labels**. The labels are checked by the `tsc` compiler and
then **removed**. At runtime it's plain JavaScript.

### 7.1 Basic type labels

```ts
let name: string = 'Alice';
let count: number = 3;
let ok: boolean = true;
let emails: string[] = ['a@example.com'];   // array of strings
```

In this project: `appName(appKey: string)` means `appKey` must be a string.

### 7.2 Function return types and Promises

```ts
async function appName(appKey: string): Promise<string> { ... }
```

`Promise<string>` reads as "a promise that resolves to a string". `Promise<void>` means
"resolves to nothing". The `<...>` part is called a **generic**: a type that takes another type
as a parameter. Other generics here: `Set<string>` (a Set of strings) and
`vi.fn<typeof fetch>()` (a mock shaped like fetch).

### 7.3 Interfaces: describing shapes

```ts
interface NotificationClient {
  send(email: string, body: string): Promise<number>;
}
```

Any object with a matching `send` method counts as a `NotificationClient`. It doesn't matter
whether it's a class or a plain object. This is called **structural typing** ("if it looks like
a duck..."). That's why the test can pass `{ appName: async () => 'ScriptRunner for Jira' }` as
an `AppCatalog`.

### 7.4 Classes, `implements`, `private`, `readonly`

TypeScript:

```ts
class NotificationHandler {
  constructor(private readonly client: NotificationClient) {}
}
```

The JavaScript it becomes:

```js
class NotificationHandler {
  constructor(client) {
    this.client = client;
  }
}
```

- `private`: only code inside the class may use it (checked at compile time).
- `readonly`: cannot be reassigned after the constructor.
- `implements X`: "check that this class matches interface X".

### 7.5 Type assertions (`as`): "trust me"

```ts
JSON.parse(body) as WebhookEvent
```

`JSON.parse` returns `any` (unknown shape). `as WebhookEvent` tells the compiler to *pretend*
it's a WebhookEvent. **No check happens at runtime.** If the JSON is missing `customerEmail`, the
code still crashes at `.trim()`. Use `as` carefully.

### 7.6 Non-null assertion (`!`)

```ts
process.env.NOTIFICATION_API_URL!
```

Environment variables have type `string | undefined` (a **union type**: "either a string or
undefined"). The `!` removes `undefined`: "I promise it's set". If it isn't, you get a runtime error.

### 7.7 `typeof` in a type position

```ts
http: typeof fetch = fetch
```

`typeof fetch` here means "the *type* of the `fetch` function". It lets you accept any function
with exactly the same signature as `fetch`, which is very handy for testing.

### 7.8 `import type`

```ts
import type { Context, SQSEvent } from 'aws-lambda';
```

Imports only types. Nothing is loaded at runtime. The `aws-lambda` types come from the
`@types/aws-lambda` package, which only contains type descriptions of what AWS sends.

### 7.9 Optional chaining (in a test)

```ts
expect(init?.method).toBe('POST');
```

`init?.method` means "if `init` is undefined, give `undefined` instead of crashing". This is
also valid modern JavaScript.

### 7.10 Quick translation table

| TypeScript | JavaScript equivalent / meaning |
|---|---|
| `x: string` | no label; TS checks `x` is a string |
| `(): Promise<T>` | async function returning T |
| `interface Foo { ... }` | nothing at runtime; a shape description |
| `class A implements Foo` | `class A`; TS checks it matches Foo |
| `private readonly x: T` in constructor | `this.x = x` |
| `value as T` | `value`; TS just believes you |
| `value!` | `value`; TS assumes not null/undefined |
| `import type {...}` | removed entirely |

---

## 8. Tooling: package.json, tsconfig, vitest

### `package.json`

```json
"scripts": { "test": "tsc && vitest run" },
"devDependencies": {
  "@types/aws-lambda": "...",   // type descriptions for AWS Lambda/SQS objects
  "@types/node": "...",         // type descriptions for Node (process.env, etc.)
  "typescript": "7.0.2",        // the tsc compiler
  "vitest": "5.1.2"             // the test runner
}
```

`npm test` does **two steps**:

1. `tsc`: type-checks every file. If any type is wrong, it stops here and tests never run.
2. `vitest run`: runs all `*.test.ts` files once.

### `tsconfig.json`

| Option | Meaning |
|---|---|
| `"target": "ES2023"` | Which JavaScript version to aim for (modern). |
| `"module": "nodenext"` | Use Node's modern module rules. |
| `"strict": true` | Turn on all the strict checks (recommended). For example, it forces you to handle possibly-undefined values. |
| `"types": ["node"]` | Load Node's global types (`process`, etc.). |
| `"noEmit": true` | Only check types, don't write `.js` files. |
| `"include": ["src", "test"]` | Which folders to check. |

> Note: there's no build/bundle script in this repo, so packaging for AWS presumably happens elsewhere.

### `vitest`

A test runner similar to Jest. `test('name', async () => { ... })` defines a test, and
`expect(a).toEqual(b)` checks a value. Vitest understands TypeScript directly, so no build step
is needed to run the tests.

---

## 9. The tests explained

### 9.1 `test/HttpNotificationClient.test.ts` ✅

```ts
const http = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 202 }));
const client = new HttpNotificationClient(http, API_URL);
expect(await client.send('alice@example.com', '...')).toBe(202);
```

- Creates a **fake fetch** that always answers with status 202.
- Injects it into the client (that's why the constructor accepts `http`).
- Checks that `send` returns 202, used `POST`, and called the right URL.
- No real network call happens.

### 9.2 `test/MarketplaceAppCatalog.test.ts` ✅ (but uses the real internet)

Calls the **real** Marketplace website and expects `'ScriptRunner for Jira'`. It has a 30-second
timeout because it's a real network call. It fails if you're offline or the site changes.

### 9.3 `test/NotificationHandler.test.ts`: the important one

**The fake email client:**

```ts
class FakeClient implements NotificationClient {
  readonly failFor = new Set<string>();   // emails that should "fail"
  readonly sentTo: string[] = [];         // emails that were "sent"

  async send(email: string, body: string): Promise<number> {
    if (this.failFor.has(email)) throw new Error('connection reset');  // pretend network error
    this.sentTo.push(email);
    return 200;
  }
}
```

**Setup before each test:**

```ts
beforeEach(() => {
  client = new FakeClient();
  handler = new NotificationHandler(client, { appName: async () => 'ScriptRunner for Jira' });
});
```

The handler gets the fake client, plus a tiny object that acts as the catalogue. Fresh copies
for every test mean tests don't affect each other.

**Helpers at the bottom:**

- `event(id, email)` builds a valid event JSON string.
- `message(id, body)` builds a fake SQS record `{ messageId, body }`.
- `batch(...messages)` wraps them as `{ Records: [...] }`.
- `failedIds(response)` pulls out just the failed IDs, e.g. `['msg-2']`.

**The three tests:**

| Test | Input | Expected | Status today |
|---|---|---|---|
| `sendsNotification` | 1 valid message for `Alice@Example.com` | no failures; sent to `alice@example.com` (lowercased) | ✅ passes |
| `malformedMessageIsReportedAsFailed` | 1 message with body `"not json"` | failures = `['msg-1']`; nothing sent | ❌ gets `[]` |
| `oneFailureDoesNotStopTheRestOfTheBatch` | 3 messages; b@ is set to fail | failures = `['msg-2']`; sent to a@ and c@ | ❌ gets `[]` |

---

## 10. Why two tests fail

### The faulty code

```ts
const failures: SQSBatchItemFailure[] = [];

try {
  for (const message of event.Records) {   // ← loop is INSIDE the try
    const webhook = this.parse(message.body);
    await this.process(webhook);
  }
} catch (e) {
  console.log('ERROR failed to process batch');   // ← only logs; never touches `failures`
}

return { batchItemFailures: failures };    // ← always returns []
```

### Bug 1: failures are never recorded

`failures` starts empty and **nothing ever adds to it**. So the handler always returns
`{ batchItemFailures: [] }`, which tells SQS "everything worked". In production this means
**failed emails are silently lost**: SQS deletes them and never retries.

### Bug 2: one bad message stops the rest

Because the `try` is **around** the loop, the first error jumps straight to `catch`, which is
**outside** the loop. The loop is over, and the remaining messages are never processed.

### Trace: `malformedMessageIsReportedAsFailed`

1. Loop starts with `msg-1`, body `"not json"`.
2. `JSON.parse("not json")` **throws** a `SyntaxError`.
3. Execution jumps to `catch` and prints `ERROR failed to process batch`. (You saw this in the test output.)
4. `failures` is still `[]`, so the handler returns `[]`.
5. Test expected `['msg-1']`, so it **fails**.

### Trace: `oneFailureDoesNotStopTheRestOfTheBatch`

1. `msg-1` (a@): parsed, processed, sent ✅ → `sentTo = ['a@example.com']`.
2. `msg-2` (b@): `FakeClient.send` **throws** `connection reset`.
3. Jump to `catch` (outside the loop) and log. **The loop is finished.**
4. `msg-3` (c@) is **never processed**.
5. Returns `[]`. Test expected `['msg-2']` and `sentTo` to include c@, so it **fails**.
   (Vitest stops at the first failing `expect`, which is why you only see the `failedIds` error.)

---

## 11. How to fix them, step by step

Open `src/NotificationHandler.ts` and find `handleRequest`.

**Step 1.** Delete the outer `try {` and its matching `} catch (e) { ... }`.

**Step 2.** Put a new `try/catch` **inside** the `for` loop, around the two lines that do the work.

**Step 3.** In the new `catch`, add the failed message's ID to `failures`, and log which message failed.

### Before

```ts
try {
  for (const message of event.Records) {
    const webhook = this.parse(message.body);
    await this.process(webhook);
  }
} catch (e) {
  console.log('ERROR failed to process batch');
}
```

### After

```ts
for (const message of event.Records) {
  try {
    const webhook = this.parse(message.body);
    await this.process(webhook);
  } catch (e) {
    console.log(`ERROR failed to process message ${message.messageId}`, e);
    failures.push({ itemIdentifier: message.messageId });
  }
}
```

### Why this works

- Each message now has **its own** safety net. An error in one message is caught, recorded and
  the loop **continues** to the next message.
- `failures.push({ itemIdentifier: message.messageId })` uses the exact shape AWS expects
  (`SQSBatchItemFailure` has a field `itemIdentifier`). TypeScript will complain if you misspell it.
- The handler returns only the IDs that really failed, so SQS retries only those.

### Trace again after the fix (3-message test)

| Message | What happens | `sentTo` | `failures` |
|---|---|---|---|
| msg-1 (a@) | sent ✅ | `[a@]` | `[]` |
| msg-2 (b@) | throws → caught → recorded | `[a@]` | `[msg-2]` |
| msg-3 (c@) | sent ✅ (loop kept going) | `[a@, c@]` | `[msg-2]` |

### Verify

```bash
npm test
```

You should see:

```
 Test Files  3 passed (3)
      Tests  5 passed (5)
```

---

## 12. Other problems found

These are not covered by the current tests, but you should know about them.

### 🔴 1. Hardcoded secret token (security, high)

**Where:** `src/notification/HttpNotificationClient.ts`, the `Authorization: 'Bearer ...'` header.
**Why it matters:** anyone with access to the repo (or its history) can call the notification API
as this service.
**What to do:** treat the token as leaked and replace it with a new one. Load it from configuration instead:

```ts
Authorization: `Bearer ${process.env.NOTIFICATION_API_TOKEN}`,
```

(Better still, AWS Secrets Manager or SSM Parameter Store.) Removing it from the code does not remove it from git history.

### 🟠 2. HTTP errors are treated as success (high)

**Where:** `HttpNotificationClient.send` returns `response.status`; `NotificationHandler.process`
ignores it.
**Why it matters:** if the API replies 500 (server error) or 429 (too many requests), the handler
thinks the email was sent. The message is deleted and the customer never gets the email.
**What to do:** treat non-2xx as a failure, so the per-message `catch` records it and SQS retries:

```ts
const status = await this.client.send(email, body);
if (status < 200 || status >= 300) {
  throw new Error(`notification API returned ${status}`);
}
```

### 🟠 3. Marketplace errors are not checked (medium)

**Where:** `MarketplaceAppCatalog.appName`.
**Why it matters:** if the app key is wrong (404) or the site is down (500), `app.name` is
`undefined` and the customer gets an email saying "undefined: Your invoice has been paid."
**What to do:**

```ts
if (!response.ok) {
  throw new Error(`marketplace returned ${response.status} for ${appKey}`);
}
```

### 🟡 4. Duplicate emails (medium)

**Where:** `NotificationHandler` (no use of `eventId`).
**Why it matters:** `WebhookEvent.ts` says the same event may be published more than once, and
SQS retries can also redeliver. Customers can get the same email twice.
**What to do:** remember which `eventId`s were already sent (for example a DynamoDB table with a
conditional write) and skip repeats.

### 🟡 5. No runtime validation of the message (low/medium)

**Where:** `parse` uses `as WebhookEvent`.
**Why it matters:** `as` checks nothing. A message without `customerEmail` crashes with
"Cannot read properties of undefined". After the fix, it's at least reported as failed.
**What to do:** check the required fields after parsing (by hand, or with a library such as `zod`).

### 🟡 6. Time zone label (low)

**Where:** `DATE_FORMAT` in `NotificationHandler.ts`.
**Why it matters:** the formatter uses the machine's local time zone, then adds the text "UTC".
AWS Lambda runs in UTC by default, so production is fine, but on a laptop in another time zone
(and in any future environment that changes `TZ`) the time would be wrong.
**What to do:** make it explicit:

```ts
new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
```

### ⚪ 7. Test depends on the real internet (low)

**Where:** `test/MarketplaceAppCatalog.test.ts`.
**What to do:** let `MarketplaceAppCatalog` accept a `fetch` in its constructor (like
`HttpNotificationClient` does) and pass a mock in the test.

### ⚪ 8. Missing environment variable gives an unclear crash (low)

**Where:** `new URL(process.env.NOTIFICATION_API_URL!)` runs when the module loads.
**Why it matters:** if the variable is missing, the Lambda fails on start-up with
"Invalid URL", which is confusing.
**What to do:** check it explicitly and throw a clear message such as
`"NOTIFICATION_API_URL is not set"`.

---

## 13. FAQ

**Q: Why does `handleRequest` take a `context` it doesn't use?**
A: AWS always passes `(event, context)`. Keeping it in the signature matches what AWS sends; it
holds things like the request ID and remaining time.

**Q: Why are there interfaces *and* classes for the same thing?**
A: So the handler depends on "something that can send", not on HTTP specifically. In tests, a
`FakeClient` can stand in. In production, `HttpNotificationClient` is used.

**Q: Does TypeScript make my code safer at runtime?**
A: Only partly. It catches mistakes **before** running (typos, wrong argument types). It does
**not** check data coming from outside (JSON from SQS, HTTP responses). That's why `as` is risky.

**Q: Why does `npm test` run `tsc` first?**
A: To make sure all types are correct. Vitest alone would *strip* types without checking them.

**Q: What does "ERROR failed to process batch" in the test output mean?**
A: It's the `console.log` in the `catch` block, which proves an error happened and was swallowed.

**Q: What happens to a message that keeps failing?**
A: SQS retries it until its "max receive count" is reached, then moves it to the dead-letter
queue (if one is configured in AWS).

---

## 14. One-hour plan and checklist

| Time | Activity | Done |
|---|---|---|
| 0:00–0:05 | Read sections 1–2 (big picture and vocabulary). | ☐ |
| 0:05–0:10 | Read section 3 and look at diagrams in section 4. | ☐ |
| 0:10–0:15 | Follow the worked example in section 5. | ☐ |
| 0:15–0:30 | Read section 6 with each source file open side by side. | ☐ |
| 0:30–0:40 | Skim the TypeScript crash course (section 7); try hovering types in VS Code. | ☐ |
| 0:40–0:45 | Read section 9 (tests). | ☐ |
| 0:45–0:55 | Read section 10, apply the fix from section 11, run `npm test` → 5 passed. | ☐ |
| 0:55–1:00 | Read section 12 and pick the next improvement (start with the secret). | ☐ |

**Useful VS Code tricks while learning:**

- **Hover** over any variable to see its type.
- **F12 / Cmd+Click** on a name to jump to where it's defined.
- **Shift+F12** to find every place something is used.
- Red squiggles are TypeScript errors; read them, they usually say exactly what's wrong.
