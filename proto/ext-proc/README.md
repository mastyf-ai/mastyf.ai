# Envoy `ext_proc` — vendored interface

These are Google's/Envoy's published **external processing** protos, unmodified, vendored so the
Agent Gateway extension service can speak the exact wire contract at runtime.

`@grpc/proto-loader` reads these at runtime, so **no `protoc` and no generated code** are involved
in the build. There is no codegen step to drift out of sync with these files.

## Why vendored rather than fetched at runtime

A security enforcement point that decides whether a request is allowed must not silently change its
mind because an upstream branch moved. The exact bytes here are pinned to immutable commit SHAs
and hashed. `PROVENANCE.json` records, for every file, the source `repo@commit` and its SHA-256.

`envoyproxy/data-plane-api` @ `e23a28a41013518863542bdd7e8daba568624bc4`
`envoyproxy/protoc-gen-validate` @ `414042a5ff2e98dc47f8161937316a25b1da5bba`
`cncf/udpa` @ `c52dc94e7fbe6449d8465faaeda22c76ca62d4ff`
`cncf/xds` @ `dba9d589def2cd10099a3a64887d859188c2f57a`

Each upstream project is Apache-2.0; its licence, fetched from the same commit, is in `licenses/`.

The set is the transitive closure of `envoy/service/ext_proc/v3/external_processor.proto`, resolved
by following `import` statements. `google/protobuf/*` imports are deliberately absent: those
well-known types ship inside `@grpc/proto-loader`.

## The interface

```
service ExternalProcessor {
  rpc Process(stream ProcessingRequest) returns (stream ProcessingResponse)
}
package envoy.service.ext_proc.v3
```

## Two traps that are easy to get wrong

**`ImmediateResponse.status` is not an enum.** In `envoy/type/v3/http_status.proto` the enum is
`StatusCode`, but `ImmediateResponse.status` has type `HttpStatus`, a *message* that wraps it:

```proto
enum  StatusCode  { Forbidden = 403; ... }
message HttpStatus { StatusCode code = 1; }
```

So the correct wire value is `status: { code: 403 }`. Passing a bare `403` — or the string
`"Forbidden"` — fails at serialization time, not at compile time.

**Header keys are lower-cased** by Envoy, and header values arrive in `HeaderValue.raw_value`.
`x-envoy*` headers and `:method` / `:authority` / `:scheme` / `host` are ignored in mutations.

## Body mode: `FULL_DUPLEX_STREAMED` (required)

Google's `CONTENT_AUTHZ` profile **requires** a custom authorization extension to speak
`ext_proc` in `FULL_DUPLEX_STREAMED` mode for body events, and to handle *every* event --
request and response headers, bodies, and trailers. A request-only `BUFFERED` flow would be
rejected by the gateway.

So this service keeps one gRPC stream open across the whole exchange
(`requestHeaders -> requestBody* -> [decision] -> responseHeaders -> responseBody* -> trailers`),
answers every message with a response in order, and only acts on the request side. See
`src/agent-gateway/README.md` for the state machine and the `parseToolCall` extractor.

Three consequences of this mode that are easy to get wrong:

- **An empty `ProcessingResponse` is not a pass-through.** For a body event it means
  "the body is empty", so acknowledging a request body without a
  `BodyMutation.streamed_response` silently truncates the request. An allowed body has
  to be echoed back. (Response events are different: echoing those is how the
  unmodified upstream response gets through.)
- **`streamed_response` chunks cap at 64 KiB**, and Google caps `ProcessingResponse` at
  128 KiB. Re-chunking is permitted, so a replayed body may be re-split rather than
  mirroring the inbound chunk boundaries.
- **Trailers and `end_of_stream` are alternative terminators.** With a trailers mode
  set, a `request_trailers` response carries the end of stream and the preceding body
  chunk must not also claim it.

And one field that is not a trap so much as a no-op: `message_timeout` on the filter
"is not implemented" in this mode, so setting it buys nothing. The only timeouts that
apply are the extension's own `grpc_service.timeout` (which fails the stream closed at
the gateway) and this service's decision timeout (which returns a `403` naming
`DECISION_TIMEOUT`). Keep the first above the second, so a slow decision surfaces as a
readable refusal rather than an opaque 5xx.

## A third trap: the `request` oneof

`ProcessingRequest` populates **exactly one** field of the `oneof request`. A test (or any
client) that writes `requestHeaders` and `requestBody` in the *same* message silently loses
one of them. Envoy sends them as separate messages, so send them separately too.
