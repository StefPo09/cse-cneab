# Plan 5 — Media uploads and a small media library

## Purpose

Make it easier for authorised editors to attach approved images and public documents to news, events, team profiles and document entries, without depending on manually pasted third-party URLs.

This is the most infrastructure-sensitive plan. Do not begin implementation until the storage and backup approach is selected and its operational requirements are documented.

## Decisions (2026-12-28)

- **Storage:** local disk on the application host (`MEDIA_DIR`), approved by the repository owner. No object storage, vendor or new cost.
- **Upload protocol:** the request body is the file; no multipart dependency. Pillow decodes and re-encodes images.
- **Model:** one `media_assets` table. Content keeps its URL fields, so external links keep working; usage is derived by matching URLs.
- **Visibility:** derived from references. A file is public only while published content uses it.
- **Alternative text:** stored on the asset and required for informative images.
- **Replacing:** choosing another file in the content form; the old one stays. A used file cannot be deleted.
- **Permissions:** administrator everything; president and secretary images only.
- **Backup:** each database backup gets a directory with its files.
- **Residual risk:** no malware scanning.

## Existing functionality and constraints

The current editorial workflow uses external media/file URLs. News, events and team profiles have optional image URLs; public documents store a file URL and metadata. The repository's editorial guide explicitly says direct uploads are not currently implemented and no storage provider has been selected. Do not assume a cloud bucket, credentials or production storage exists.

## Goals

- Upload approved cover images for news and events.
- Upload approved member profile photographs.
- Upload public PDFs and supported document types for the public documents section.
- Browse and reuse existing uploaded assets in a simple admin media library.
- Replace or detach an asset from content without accidentally deleting an asset still in use.
- Optimise images and generate suitable responsive variants.
- Store and expose alternative text for informative images, with decorative-image handling.
- Keep upload permissions separate from public read access.

## Storage decision — mandatory before coding

Compare the following options against deployment topology, budget, backup and recovery responsibilities:
1. Object storage/media service with private upload credentials and public delivery for approved assets.
2. Persistent local disk attached to the single application host, only if deployment and backup guarantees are reliable.
3. Another existing storage provider already used by the deployment, if verified.

Do not store uploaded media inside the frontend source tree, Git repository, ephemeral container filesystem or SQLite database blobs. Do not select a vendor or add paid infrastructure without the repository owner approving the choice. Document environment variables, lifecycle, cost assumptions, retention, backup/restore and migration implications.

## Upload security

- Restrict uploads to an explicit allowlist of file types and MIME types; do not trust filename extensions or browser-provided Content-Type alone.
- Verify file signatures where practical.
- Set conservative per-file and total size limits.
- Generate server-side random object names; never trust a user-supplied path.
- Prevent path traversal, executable uploads, scriptable SVG/HTML uploads and content-type sniffing.
- Use malware scanning if the selected infrastructure supports it; document the residual risk if it does not.
- Require authenticated, authorised upload requests and verify ownership/permissions for replacement/deletion.
- Rate-limit uploads and return safe, actionable errors.
- Use signed upload/download operations where appropriate; never expose storage credentials to the browser.
- Ensure public URLs only resolve to intentionally public assets. Private/admin material must not become public through predictable URLs.
- Avoid logging file contents, secrets or unnecessary personal metadata.

## Media library and editorial experience

- Show thumbnail, filename/title, type, size, upload date and whether an asset is currently used.
- Search/filter by type and reuse an existing asset.
- Support alternative text for informative images and an explicit decorative choice.
- Provide a preview and confirmation before replacing/removing an asset.
- Warn when deleting an asset referenced by published content; prefer soft deletion/orphan review over destructive deletion.
- Preserve existing external URL support during migration so old content does not break.
- Add image dimensions/aspect ratio guidance to avoid layout shifts and improve loading.

## Data/API design

Inspect current models and URL fields. Add a media asset entity only if needed for ownership, metadata, references and lifecycle. Use migrations and explicit relationships or reference validation. Define public read behavior and protected upload/manage endpoints. Ensure content rendering can handle both legacy external URLs and newly managed assets.

## Accessibility, privacy and rights

Only upload material CȘE has permission to publish. Do not upload student photographs or identifiable material without the necessary approval/consent. Do not expose EXIF/GPS metadata; strip it from public images where practical. Require meaningful alt text for informative images. Public documents must be reviewed for personal information before publication.

## Testing and acceptance criteria

- Upload allowlist, size limits, signature checks and invalid file rejection are tested.
- Unauthenticated and unauthorised users cannot upload, replace or delete.
- Public assets are accessible only according to explicit visibility; private assets remain private.
- Existing external URLs still render.
- Replacement/deletion does not break other content references.
- Image optimisation, alt text, responsive variants and layout dimensions work.
- Backup and restore procedures include media and are tested, not merely database rows.
- Failure handling covers interrupted uploads and storage-provider errors.
- Add unit, API, security and end-to-end tests. Run full CI.

## Out of scope

A full DAM platform, video transcoding, public user uploads, comments, AI image generation, unrestricted file hosting and automatic publication of uploaded material.

## Implementation guidance for Claude

Do not start by writing upload endpoints. First inspect deployment/storage configuration, propose the viable storage option and request owner approval for any new service or cost. Implement only after that decision. Do not merge or deploy.