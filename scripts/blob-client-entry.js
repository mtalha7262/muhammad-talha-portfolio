/* Browser entry for the vendored Vercel Blob client SDK.
   Bundled with esbuild into js/vendor/vercel-blob-client.js (see README).
   - upload:          classic client-token upload (BLOB_READ_WRITE_TOKEN)
   - uploadPresigned: OIDC presigned upload (BLOB_STORE_ID + VERCEL_OIDC_TOKEN) */
export { upload, uploadPresigned, handleUpload, handleUploadPresigned } from "@vercel/blob/client";
