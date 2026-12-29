# Security Specification (`محطات جي اويل`)

## 1. Data Invariants
1. **Default Deny**: All unmatched paths in Firestore are denied by default (`match /{document=**}`).
2. **Admin-Only Station Mutations**: Only verified administrators (`isAdmin()`) with `request.auth.token.email_verified == true` may create, update, or delete documents in `/stations/{stationId}`, `/stationPhotos/{stationId}`, `/stationAds/{adId}`, `/sponsoredAds/{adId}`, and `/admins/{adminId}`.
3. **Saudi Bounds & Schema Integrity**: Every station document must have valid types, bounded string lengths (`name <= 120`, `address <= 240`, `notes <= 240`), bounded `fuelTypes` array (`1..8` items), coordinates inside Saudi Arabia (`16.38 <= lat <= 32.16`, `34.49 <= lng <= 55.67`), immutable `authorUid`/`createdAt`, and server-enforced `request.time` timestamps.
4. **Scoped List Queries**: Public `list` queries on `/stations`, `/stationPhotos`, `/stationAds`, and `/sponsoredAds` strictly require `resource.data.isActive == true || isAdmin()`. Inactive or draft documents are invisible to non-admins.
5. **Relational Integrity for Photos & Ads**: Creating a `/stationPhotos/{stationId}` or `/stationAds/{adId}` document requires the parent `/stations/{stationId}` document to exist (`exists(...)`), and `stationId` is immutable on update.
6. **No PII Exposure**: `/admins/{adminId}` is strictly unreadable and unwritable by non-admins; `/stations`, `/stationPhotos`, `/stationAds`, `/sponsoredAds`, and `/liveShares` contain zero user PII (`email`, `phone`).
7. **Live Location Share Secrecy & Expiration**:
   - `/liveShares` strictly forbids `list` (`allow list: if false;`) so no user can discover or scrape active shares.
   - `/liveShares/{shareId}` `shareId` must be at least 32 characters (`^[a-zA-Z0-9_\-]+$`), and `get` succeeds ONLY while `isActive == true` AND (`!('expiresAt' in existing()) || existing().expiresAt == null || request.time < existing().expiresAt`).
   - `/liveShareControls/{shareId}` is completely unreadable (`allow get, list: if false;`) and stores the cryptographic `ownerKey` (>= 32 chars). Every `create` or `update` on `/liveShares/{shareId}` requires an atomic batch update on `/liveShareControls/{shareId}` (`getAfter(...).data.updatedAt == request.time`) proving possession of the immutable `ownerKey`.

## 2. The "Dirty Dozen" Attack Payloads (Must All Be Denied)
1. **Unauthenticated Station Create**: Anonymous/unauthenticated `POST /stations/s1` -> `PERMISSION_DENIED`.
2. **Non-Admin Verified User Create**: Authenticated driver (non-admin email) attempting `POST /stations/s1` -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: Token claiming admin email with `email_verified: false` -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection**: Admin create payload adding `"isVerified": true` or `"extraField": 123` -> `PERMISSION_DENIED` (`hasOnly` rejection).
5. **Identity Spoofing**: Admin create payload setting `authorUid` to another user's UID -> `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: Admin create/update payload passing a backdated timestamp instead of `request.time` -> `PERMISSION_DENIED`.
7. **Immutable Field Tampering**: Admin update attempting to change `createdAt` or `authorUid` -> `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)` + equality check).
8. **ID Poisoning**: Document ID containing invalid characters or `> 128` chars (e.g. `../etc/passwd` or 500-char string) -> `PERMISSION_DENIED` (`isValidId`).
9. **Resource Exhaustion / Denial of Wallet**: Passing a 10KB string in `name` or 50-element `fuelTypes` array -> `PERMISSION_DENIED`.
10. **Out-of-Bounds Coordinates**: Creating a station outside Saudi Arabia (e.g. `lat: 51.5, lng: -0.12`) -> `PERMISSION_DENIED`.
11. **Orphaned Photo Document**: Creating `/stationPhotos/nonexistent_id` when `/stations/nonexistent_id` does not exist -> `PERMISSION_DENIED`.
12. **Privilege Escalation**: Driver attempting to write `/admins/{uid}` to promote themselves -> `PERMISSION_DENIED`.
13. **Live Share Enumeration**: Any user attempting `LIST /liveShares` or `LIST /liveShareControls` -> `PERMISSION_DENIED`.
14. **Expired or Revoked Live Share Read**: Reading `/liveShares/{shareId}` after `isActive == false` or `request.time >= expiresAt` -> `PERMISSION_DENIED`.
15. **Live Share Hijack Without OwnerKey**: Updating `/liveShares/{shareId}` without an atomic matching `ownerKey` write to `/liveShareControls/{shareId}` -> `PERMISSION_DENIED`.
16. **Short Guessable Share ID**: Creating `/liveShares/abc123` (< 32 chars) -> `PERMISSION_DENIED`.
17. **Orphaned Station Ad**: Creating `/stationAds/ad1` referencing a non-existent `stationId` -> `PERMISSION_DENIED`.
18. **Non-Admin Ad Mutation**: Authenticated driver attempting to create/update/delete `/stationAds/ad1` -> `PERMISSION_DENIED`.
19. **Station Ad Shadow Field / Oversized Title**: Admin writing extra key or `title > 120` or `description > 500` in `/stationAds/ad1` -> `PERMISSION_DENIED`.
20. **Non-Admin Sponsored Ad Mutation**: Authenticated driver attempting to write `/sponsoredAds/main` -> `PERMISSION_DENIED`.
21. **Unsafe Sponsored Media URL**: Passing `javascript:...` or `http://...` in `/sponsoredAds/main.mediaUrl` -> `PERMISSION_DENIED`.
