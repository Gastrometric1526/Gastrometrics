// The barcode reader must not fall back to a hosted third-party CDN.
import { readFileSync,writeFileSync,mkdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import { dirname,join } from "node:path"
const require=createRequire(import.meta.url)
const root=join(dirname(fileURLToPath(import.meta.url)),"..")
const bytes=readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm"))
const digest=createHash("sha256").update(bytes).digest("hex")
if(bytes.length!==958792||digest!=="98354cd653ca45dd875673c34ab4b0e995672f3eda758d6ab79a1ed8b77811f1")throw new Error("Unexpected ZXing WASM content/version; do not build.")
const out=join(root,"public","barcode")
mkdirSync(out,{recursive:true})
writeFileSync(join(out,"zxing_reader.wasm"),bytes)
console.log("[barcode] verified self-hosted ZXing-WASM 3.1.9 reader")
const writer=readFileSync(require.resolve("zxing-wasm/writer/zxing_writer.wasm"))
if(writer.length!==554550||createHash("sha256").update(writer).digest("hex")!=="360244f0ae18bbdb285f89f76e93ae4cc9c1983c1accec73e2b2bbea59a4486c")throw new Error("Unexpected ZXing writer WASM; do not build.")
writeFileSync(join(out,"zxing_writer.wasm"),writer)
console.log("[barcode] verified self-hosted ZXing-WASM 3.1.9 writer")
