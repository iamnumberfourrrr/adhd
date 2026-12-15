---
recipe: API reference
useFor: Reference for an HTTP API, listing each endpoint with its parameters, request and response bodies, and examples.
components: [tldr, callout, endpoint, schema, code, command]
---

# Sessions API

<!-- What the API is for, its base URL and how to authenticate, in two or three sentences. -->
<x-tldr>
Manage user sessions. Base URL `https://api.example.com/v1`; every request needs a bearer token with the `sessions:*` scopes it uses.
</x-tldr>

## Authentication

<!-- One runnable request that proves auth works. Readers copy it first. -->
<x-command>
$ curl -H "Authorization: Bearer $TOKEN" https://api.example.com/v1/me
</x-command>

## Types

<!-- Shapes shared by several endpoints, once each. One field per line: "name: type — description",
     with a ? after the name for optional fields and dotted names for nested fields. -->
<x-schema title="Session">
id: string — Opaque id, safe to log.
user: object — Who the session belongs to.
user.id: string — The user's id.
user.email?: string — Missing for service accounts.
expiresAt: ISO 8601 date — Absolute expiry; sessions never extend.
</x-schema>

## Endpoints

<!-- One endpoint per block, in the order a client would call them. Inside: one sentence on what it does,
     a Parameters table (Name, In, Type, Required, Description), a Responses table (Status, Meaning),
     then an example response. Use a schema for request bodies with more than a couple of fields. -->
<x-endpoint method="GET" path="/v1/users/{id}/sessions" summary="List a user's sessions">

Returns active sessions, newest first. Requires `sessions:read`.

**Parameters**

| Name | In | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string | yes | The user's id. |
| `limit` | query | integer | no | At most this many; default 20, max 100. |

**Responses**

| Status | Meaning |
| --- | --- |
| `200` | A list of Session objects. |
| `404` | No such user. |

<x-code lang="json" title="200 response">
{
  "sessions": [
    { "id": "ses_81f2", "user": { "id": "usr_42" }, "expiresAt": "2026-12-31T00:00:00Z" }
  ]
}
</x-code>

</x-endpoint>

<x-endpoint method="DELETE" path="/v1/sessions/{id}" summary="Revoke one session">

Logs the session out immediately. Requires `sessions:admin`.

**Responses**

| Status | Meaning |
| --- | --- |
| `204` | Revoked. |
| `404` | No such session, or already revoked. |

</x-endpoint>

## Errors

<!-- The error shape all endpoints share, and anything surprising about status codes. -->
<x-schema>
error.code: string — Stable machine-readable code, e.g. `not_found`.
error.message: string — Human-readable; do not parse it.
</x-schema>

<x-callout kind="note">
Rate limits return `429` with a `Retry-After` header in seconds.
</x-callout>
