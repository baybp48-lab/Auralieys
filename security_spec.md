# Zynova Firestore Security Specification (Phase 0)

## 1. Data Invariants
- All user data lives under `/users/{userId}` and is strictly scoped to the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
- PII (`email`) is strictly isolated in `/users/{userId}/private/account` and never placed on `/users/{userId}`.
- No blanket `isSignedIn()` reads or collection `list` operations exist on any user collection.
- All document IDs are validated with `isValidId(id)` matching `^[a-zA-Z0-9_\-]+$` (length <= 128).
- All timestamps (`createdAt`, `updatedAt`) MUST equal `request.time`; `createdAt` and `uid` are immutable on update.
- All writes enforce strict allowlisted keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) and full string/number bounds.
- Subcollection writes require the parent `/users/{userId}` document to exist (`exists(...)` Master Gate) and belong to `request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read of `/users/userA`. -> PERMISSION_DENIED
2. Cross-user read of `/users/userA` by `userB`. -> PERMISSION_DENIED
3. Cross-user read of `/users/userA/private/account` (PII leak) by `userB`. -> PERMISSION_DENIED
4. Unverified email write (`email_verified: false`) to `/users/userA`. -> PERMISSION_DENIED
5. Identity spoofing: `userB` creates `/users/userA` with `{ uid: "userA" }`. -> PERMISSION_DENIED
6. Shadow field injection on create: `/users/userA` with extra `{ isAdmin: true }`. -> PERMISSION_DENIED
7. Shadow field injection on update: `/users/userA` modifying `role` or `isVerified`. -> PERMISSION_DENIED
8. Client timestamp tampering: `createdAt` or `updatedAt` set to past/future instead of `request.time`. -> PERMISSION_DENIED
9. Immutable field mutation: updating `uid` or `createdAt` on `/users/userA/preferences/studio`. -> PERMISSION_DENIED
10. Value poisoning: `displayName` set to 1000-char string or non-string (`12345`). -> PERMISSION_DENIED
11. Invalid ID poisoning: writing to `/users/invalid$id!` or ID longer than 128 chars. -> PERMISSION_DENIED
12. Collection scraping via `list` query on `/users` or `/users/userA/private`. -> PERMISSION_DENIED
